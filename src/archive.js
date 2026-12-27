'use strict';

const fs = require('fs');
const path = require('path');
const { createZip, readZip } = require('./zip');
const { validateProject } = require('./validate');

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function formatValidationFailures(errors) {
  return errors.map((message) => `  - ${message}`).join('\n');
}

function defaultExportPath(projectDir) {
  return path.resolve(`${projectDir}.aia`);
}

function safeRelative(root, file) {
  const relative = path.relative(root, file);
  if (
    !relative ||
    relative === '..' ||
    relative.startsWith('..' + path.sep) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`Refusing to package path outside project root: ${file}`);
  }
  return toPosix(relative);
}

function replaceDirectoryAtomically(stagingDir, targetDir) {
  let backupDir = null;
  if (fs.existsSync(targetDir)) {
    backupDir = path.join(
      path.dirname(targetDir),
      `.backup-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
    );
    fs.renameSync(targetDir, backupDir);
  }
  try {
    fs.renameSync(stagingDir, targetDir);
  } catch (err) {
    if (backupDir) {
      try {
        fs.renameSync(backupDir, targetDir);
      } catch (_) {
        // Keep the backup if restoration fails; the error still surfaces.
      }
    }
    throw err;
  }
  if (backupDir) {
    try {
      fs.rmSync(backupDir, { recursive: true, force: true });
    } catch (_) {
      // Best effort cleanup; the import itself has already succeeded.
    }
  }
}

/**
 * Export a validated project directory as a deterministic .aia archive.
 *
 * Fresh app-mode YAIL is generated in memory during validation and included
 * unless includeYail is false. No project files are modified on disk.
 */
async function exportAia(options = {}) {
  const projectArg = options.projectDir || options.target;
  if (!projectArg) {
    throw new Error('export requires a project directory');
  }
  const projectDir = path.resolve(projectArg);
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
    throw new Error(`export requires a project directory: ${projectArg}`);
  }

  const validation = await validateProject({
    target: projectDir,
    runtime: options.runtime,
    verbose: options.verbose,
  });
  if (!validation.ok) {
    throw new Error(`Project validation failed:\n${formatValidationFailures(validation.errors)}`);
  }

  const standardProperties = path.join(
    validation.projectRoot,
    'youngandroidproject',
    'project.properties'
  );
  if (
    !validation.propertiesPath ||
    path.resolve(validation.propertiesPath) !== path.resolve(standardProperties)
  ) {
    throw new Error(
      'export requires the standard App Inventor layout with youngandroidproject/project.properties'
    );
  }
  const sourceRootRelative = safeRelative(validation.projectRoot, validation.sourceDir);
  if (sourceRootRelative !== 'src') {
    throw new Error(
      `export requires the standard source directory "src" (project.properties source resolves to "${sourceRootRelative}")`
    );
  }
  const assetsRootRelative = validation.assetsDir
    ? safeRelative(validation.projectRoot, validation.assetsDir)
    : 'assets';
  if (assetsRootRelative !== 'assets') {
    throw new Error(
      `export requires the standard assets directory "assets" (project.properties assets resolves to "${assetsRootRelative}")`
    );
  }

  const includeYail = options.includeYail !== false;
  const entries = [];
  entries.push({
    name: 'youngandroidproject/project.properties',
    data: fs.readFileSync(validation.propertiesPath),
  });

  for (const screen of validation.screens) {
    const scmEntry = safeRelative(validation.projectRoot, screen.scmPath);
    entries.push({ name: scmEntry, data: fs.readFileSync(screen.scmPath) });
    entries.push({ name: safeRelative(validation.projectRoot, screen.bkyPath), data: fs.readFileSync(screen.bkyPath) });
    if (includeYail) {
      entries.push({
        name: scmEntry.replace(/\.scm$/i, '.yail'),
        data: Buffer.from(screen.yail, 'utf8'),
      });
    }
  }

  if (validation.assetsDir && validation.assets.length > 0) {
    for (const asset of validation.assets) {
      entries.push({
        name: `assets/${asset.name}`,
        data: fs.readFileSync(path.join(validation.assetsDir, asset.name)),
      });
    }
  }

  const zipBuffer = createZip(entries);
  const outPath = options.outPath
    ? path.resolve(options.outPath)
    : defaultExportPath(projectDir);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, zipBuffer);
  fs.renameSync(tmpPath, outPath);

  return {
    outPath,
    bytes: zipBuffer.length,
    entries: entries.map((entry) => entry.name).sort(),
    screens: validation.screens.length,
    assets: validation.assets.length,
    includeYail,
    validation,
  };
}

/**
 * Safely extract an .aia archive into a new (or empty) directory and validate it.
 */
async function importAia(options = {}) {
  const aiaArg = options.aiaPath || options.target;
  if (!aiaArg) {
    throw new Error('import requires an .aia archive path');
  }
  const aiaPath = path.resolve(aiaArg);
  let aiaStat;
  try {
    aiaStat = fs.statSync(aiaPath);
  } catch (_) {
    throw new Error(`Archive not found: ${aiaArg}`);
  }
  if (!aiaStat.isFile()) {
    throw new Error(`Archive path is not a file: ${aiaArg}`);
  }

  const outArg = options.outDir || options.out;
  if (!outArg) {
    throw new Error('import requires --out <project-dir>');
  }
  const outDir = path.resolve(outArg);

  const archiveBuffer = fs.readFileSync(aiaPath);
  // readZip verifies CRC/sizes and rejects unsafe names, symlinks, encryption,
  // ZIP64, and unsupported compression before anything is written.
  const entries = readZip(archiveBuffer);
  const fileEntries = entries.filter((entry) => !entry.isDirectory);
  const names = new Set(fileEntries.map((entry) => entry.name));

  if (!names.has('youngandroidproject/project.properties')) {
    throw new Error(
      'Invalid .aia archive: missing required youngandroidproject/project.properties'
    );
  }
  const screenFiles = [...names].filter(
    (name) => name.startsWith('src/') && /\.scm$/i.test(name)
  );
  if (screenFiles.length === 0) {
    throw new Error('Invalid .aia archive: no screen .scm files found under src/');
  }

  if (fs.existsSync(outDir)) {
    const stat = fs.statSync(outDir);
    if (!stat.isDirectory()) {
      throw new Error(`Output path exists and is not a directory: ${outDir}`);
    }
    if (fs.readdirSync(outDir).length > 0) {
      throw new Error(`Refusing to import into a non-empty directory: ${outDir}`);
    }
  }
  // Extract and validate in a sibling staging directory. The output directory
  // is only created/swapped after extraction and validation both succeed, so a
  // failed import leaves no partial project blocking a retry.
  const outParent = path.dirname(outDir);
  fs.mkdirSync(outParent, { recursive: true });
  const stagingDir = fs.mkdtempSync(path.join(outParent, '.import-'));
  let validation;
  try {
    const stagingPrefix = stagingDir.endsWith(path.sep)
      ? stagingDir
      : stagingDir + path.sep;
    for (const entry of entries) {
      const target = path.resolve(stagingDir, ...entry.name.split('/'));
      if (target !== stagingDir && !target.startsWith(stagingPrefix)) {
        throw new Error(`Unsafe extraction target: ${entry.name}`);
      }
      if (entry.isDirectory) {
        fs.mkdirSync(target, { recursive: true });
        continue;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entry.data);
    }

    validation = await validateProject({
      target: stagingDir,
      runtime: options.runtime,
      verbose: options.verbose,
    });
    if (!validation.ok) {
      throw new Error(
        `Imported project validation failed (${outDir}):\n${formatValidationFailures(validation.errors)}`
      );
    }
    replaceDirectoryAtomically(stagingDir, outDir);
  } catch (err) {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch (_) {
      // Best effort cleanup; the output directory was not published.
    }
    throw err;
  }

  // Re-run validation against the final path so returned metadata (projectRoot,
  // screen/asset paths) refers to outDir rather than the staging directory.
  const finalValidation = await validateProject({
    target: outDir,
    runtime: options.runtime,
    verbose: options.verbose,
  });
  if (!finalValidation.ok) {
    throw new Error(
      `Imported project validation failed (${outDir}):\n${formatValidationFailures(finalValidation.errors)}`
    );
  }

  return {
    outDir,
    entries: fileEntries.map((entry) => entry.name).sort(),
    validation: finalValidation,
  };
}

module.exports = { exportAia, importAia, formatValidationFailures, defaultExportPath };
