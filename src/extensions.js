'use strict';

// External component (.aix) support for ai2cli.
//
// - addExtension() safely unpacks a .aix archive (validated by src/zip.js) into
//   <project>/assets/external_comps/<package>/ after checking for a component
//   descriptor (components.json or component.json) and a runtime jar.
// - loadExternalComponents() discovers and hydrates previously added extension
//   descriptors for Blockly/YAIL generation, validation, linting, tree,
//   describe, and the preview Companion bridge.

const fs = require('fs');
const path = require('path');
const { readZip, validateEntryName } = require('./zip');
const { readJavaProperties } = require('./properties');
const { resolveProject } = require('./scaffold');

const PACKAGE_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/;
const DESCRIPTOR_NAMES = ['components.json', 'component.json'];
const JAR_RELATIVES = ['classes.jar', 'files/AndroidRuntime.jar', 'AndroidRuntime.jar'];

function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

function isWithin(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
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
      // A leftover hidden backup is ignored by extension discovery.
    }
  }
}

function findPropertiesFile(root) {
  for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
    const candidate = path.join(root, rel);
    try {
      if (fs.lstatSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {
      // Try the next candidate.
    }
  }
  return null;
}

function projectRootForProperties(propertiesPath) {
  const dir = path.dirname(propertiesPath);
  if (
    path.basename(dir) === 'youngandroidproject' &&
    path.basename(propertiesPath) === 'project.properties'
  ) {
    return path.dirname(dir);
  }
  return dir;
}

function findProjectRootForScm(scmPath) {
  let dir = path.dirname(path.resolve(scmPath));
  for (let i = 0; i < 12; i++) {
    const propertiesPath = findPropertiesFile(dir);
    if (propertiesPath) {
      return projectRootForProperties(propertiesPath);
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function resolveAssetsDirForProject(projectRoot, options = {}) {
  if (options.assetsDir) {
    return path.resolve(options.assetsDir);
  }
  const root = path.resolve(projectRoot);
  const propertiesPath = findPropertiesFile(root);
  if (propertiesPath) {
    const properties = readJavaProperties(propertiesPath);
    if (properties.assets) {
      return path.resolve(path.dirname(propertiesPath), properties.assets);
    }
    const standard = path.basename(path.dirname(propertiesPath)) === 'youngandroidproject';
    return path.resolve(path.dirname(propertiesPath), standard ? '../assets' : 'assets');
  }
  return path.join(root, 'assets');
}

function packageFromType(type) {
  const lastDot = type.lastIndexOf('.');
  if (lastDot <= 0) {
    throw new Error(`component type must be a fully-qualified class name (found ${JSON.stringify(type)})`);
  }
  return type.slice(0, lastDot);
}

function normalizeDescriptor(item, label = 'component descriptor') {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error(`${label}: expected a JSON object`);
  }
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const type = typeof item.type === 'string' ? item.type.trim() : '';
  if (!name) {
    throw new Error(`${label}: missing required "name"`);
  }
  if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`${label}: invalid component name ${JSON.stringify(item.name)}`);
  }
  if (!type || !PACKAGE_RE.test(type)) {
    throw new Error(
      `${label}: "type" must be a fully-qualified class name such as com.example.ext.MyComponent`
    );
  }
  if (item.version === undefined || item.version === null || String(item.version).trim() === '') {
    throw new Error(`${label}: missing required "version"`);
  }
  return {
    ...item,
    name,
    type,
    version: String(item.version),
    external: 'true',
    properties: Array.isArray(item.properties) ? item.properties : [],
    blockProperties: Array.isArray(item.blockProperties) ? item.blockProperties : [],
    events: Array.isArray(item.events) ? item.events : [],
    methods: Array.isArray(item.methods) ? item.methods : [],
  };
}

function parseDescriptorText(text, label) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`${label}: invalid JSON (${err.message})`);
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : null;
  if (!list || list.length === 0) {
    throw new Error(`${label}: expected a component descriptor array (or object)`);
  }
  return list.map((item, index) => normalizeDescriptor(item, `${label}[${index}]`));
}

function readDescriptorFile(dir) {
  for (const fileName of DESCRIPTOR_NAMES) {
    const file = path.join(dir, fileName);
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch (_) {
      continue;
    }
    if (stat.isSymbolicLink()) {
      throw new Error(`${fileName}: symlinks are not allowed`);
    }
    if (!stat.isFile()) {
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    return { fileName, file, descriptors: parseDescriptorText(text, fileName) };
  }
  return null;
}

/**
 * Discover and hydrate external components stored under
 * <project>/assets/external_comps/<package>/.
 *
 * Directories without a descriptor file are ignored (this preserves arbitrary
 * .aia contents and legacy layouts); malformed descriptor files are reported
 * in `errors` and skipped.
 */
function loadExternalComponents(projectRoot, options = {}) {
  const result = {
    projectRoot: projectRoot ? path.resolve(projectRoot) : null,
    assetsDir: null,
    externalDir: null,
    packages: [],
    components: [],
    errors: [],
  };
  if (!projectRoot) {
    return result;
  }
  const assetsDir = resolveAssetsDirForProject(projectRoot, options);
  result.assetsDir = assetsDir;
  const externalDir = path.join(assetsDir, 'external_comps');
  result.externalDir = externalDir;

  let dirStat;
  try {
    dirStat = fs.lstatSync(externalDir);
  } catch (_) {
    return result;
  }
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    return result;
  }

  let entries;
  try {
    entries = fs.readdirSync(externalDir, { withFileTypes: true });
  } catch (err) {
    result.errors.push(`external_comps: cannot read directory (${err.message})`);
    return result;
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    // Hidden directories are staging/backup leftovers, never installed packages.
    if (entry.name.startsWith('.')) {
      continue;
    }
    const dir = path.join(externalDir, entry.name);
    if (entry.isSymbolicLink() || !entry.isDirectory()) {
      continue;
    }
    let descriptor;
    try {
      descriptor = readDescriptorFile(dir);
    } catch (err) {
      result.errors.push(`external_comps/${entry.name}: ${err.message}`);
      continue;
    }
    if (!descriptor) {
      // No components.json/component.json: not an installed extension.
      continue;
    }
    const descriptors = descriptor.descriptors.map((item) => ({
      ...item,
      packageName: packageFromType(item.type),
      packageDir: entry.name,
    }));
    result.packages.push({
      name: entry.name,
      dir,
      descriptorFile: descriptor.fileName,
      descriptors,
    });
    for (const item of descriptors) {
      result.components.push(item);
    }
  }
  return result;
}

/**
 * Extract a .aix archive into <project>/assets/external_comps/<package>/.
 *
 * Rejects zip-slip/unsafe entries via src/zip.js readZip(), requires a
 * components.json/component.json descriptor and a classes.jar /
 * AndroidRuntime.jar runtime jar, and derives the package directory from the
 * descriptor's fully-qualified component type.
 */
function addExtension(options = {}) {
  const rootArg = options.root;
  if (!rootArg) {
    throw new Error('add-extension requires --root <project>');
  }
  const fileArg = options.file;
  if (!fileArg) {
    throw new Error('add-extension requires a .aix file');
  }
  const project = resolveProject(rootArg);
  const sourcePath = path.resolve(fileArg);
  let sourceStat;
  try {
    sourceStat = fs.lstatSync(sourcePath);
  } catch (_) {
    throw new Error(`Extension archive not found: ${fileArg}`);
  }
  if (sourceStat.isSymbolicLink()) {
    throw new Error(`Extension archive must not be a symlink: ${fileArg}`);
  }
  if (!sourceStat.isFile()) {
    throw new Error(`Extension archive is not a regular file: ${fileArg}`);
  }

  // readZip verifies CRC/sizes and rejects unsafe names (zip-slip, absolute,
  // drive, backslash, NUL, ".", ".."), symlinks, encryption, and ZIP64.
  const entries = readZip(fs.readFileSync(sourcePath));
  const fileEntries = entries.filter((entry) => !entry.isDirectory);

  const descriptorCandidates = [];
  for (const entry of fileEntries) {
    const base = path.posix.basename(entry.name);
    if (!DESCRIPTOR_NAMES.includes(base)) {
      continue;
    }
    const prefix = entry.name.slice(0, entry.name.length - base.length);
    const prefixEnd = prefix.endsWith('/') ? prefix : `${prefix}/`;
    const hasJar = JAR_RELATIVES.some((jarRel) =>
      fileEntries.some((candidate) =>
        prefixEnd === ''
          ? candidate.name === jarRel
          : candidate.name === `${prefixEnd}${jarRel}`
      )
    );
    descriptorCandidates.push({ entry, base, prefixEnd, hasJar });
  }

  if (descriptorCandidates.length === 0) {
    throw new Error(
      `Invalid .aix archive (${fileArg}): missing components.json or component.json`
    );
  }
  const jarsPresent = descriptorCandidates.filter((candidate) => candidate.hasJar);
  if (jarsPresent.length === 0) {
    throw new Error(
      `Invalid .aix archive (${fileArg}): missing classes.jar or AndroidRuntime.jar alongside the component descriptor`
    );
  }
  // Prefer components.json over component.json within the same root prefix.
  const prefixSet = new Set(jarsPresent.map((candidate) => candidate.prefixEnd));
  if (prefixSet.size > 1) {
    throw new Error(
      `Invalid .aix archive (${fileArg}): multiple extension roots found ` +
        `(${[...prefixSet].map((p) => p || '/').join(', ')}); add each extension archive separately`
    );
  }
  const prefixEnd = jarsPresent[0].prefixEnd;
  const sameRoot = jarsPresent.filter((candidate) => candidate.prefixEnd === prefixEnd);
  const preferred =
    sameRoot.find((candidate) => candidate.base === 'components.json') ||
    sameRoot.find((candidate) => candidate.base === 'component.json');
  const descriptorText = preferred.entry.data.toString('utf8');
  const descriptors = parseDescriptorText(
    descriptorText,
    prefixEnd ? `${prefixEnd}${preferred.base}` : preferred.base
  );

  const packages = new Set(descriptors.map((descriptor) => packageFromType(descriptor.type)));
  if (packages.size !== 1) {
    throw new Error(
      `Invalid .aix archive (${fileArg}): component descriptors span multiple packages ` +
        `(${[...packages].join(', ')}); add each package as a separate extension`
    );
  }
  const packageName = [...packages][0];
  if (!PACKAGE_RE.test(packageName)) {
    throw new Error(
      `Invalid .aix archive (${fileArg}): unsafe extension package name ${JSON.stringify(packageName)}`
    );
  }

  const assetsDir = project.assetsDir;
  const externalCompsDir = path.join(assetsDir, 'external_comps');
  if (!isWithin(project.projectRoot, externalCompsDir)) {
    throw new Error('Refusing to install extension outside the project assets directory');
  }
  const targetDir = path.resolve(externalCompsDir, packageName);
  if (!isWithin(externalCompsDir, targetDir) || path.dirname(targetDir) !== externalCompsDir) {
    throw new Error(`Refusing to install extension outside external_comps: ${packageName}`);
  }
  fs.mkdirSync(externalCompsDir, { recursive: true });

  let existing = null;
  try {
    existing = fs.lstatSync(targetDir);
  } catch (_) {
    existing = null;
  }
  if (existing) {
    if (existing.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite symlink extension directory: ${targetDir}`);
    }
    if (!existing.isDirectory()) {
      throw new Error(`Extension target exists and is not a directory: ${targetDir}`);
    }
  }
  // Extract into a sibling staging directory first, then swap atomically. The
  // previous extension (if any) stays intact until every entry is written.
  const stagingDir = fs.mkdtempSync(path.join(externalCompsDir, '.stage-'));
  const extracted = [];
  try {
    for (const entry of fileEntries) {
      if (prefixEnd !== '' && !entry.name.startsWith(prefixEnd)) {
        continue;
      }
      const relative = prefixEnd === '' ? entry.name : entry.name.slice(prefixEnd.length);
      if (!relative) {
        continue;
      }
      // Re-validate the stripped relative path before writing it.
      validateEntryName(relative);
      const segments = relative.split('/');
      const target = path.resolve(stagingDir, ...segments);
      if (!isWithin(stagingDir, target) || target === stagingDir) {
        throw new Error(`Unsafe extraction target: ${relative}`);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entry.data);
      extracted.push(relative);
    }
    replaceDirectoryAtomically(stagingDir, targetDir);
  } catch (err) {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch (_) {
      // Best effort cleanup; a hidden staging directory is ignored by discovery.
    }
    throw new Error(`Failed to unpack extension archive (${fileArg}): ${err.message}`);
  }

  return {
    projectDir: project.projectRoot,
    assetsDir,
    package: packageName,
    targetDir,
    components: descriptors.map((descriptor) => ({
      name: descriptor.name,
      type: descriptor.type,
      version: descriptor.version,
    })),
    files: extracted.sort(),
    bytes: sourceStat.size,
  };
}

module.exports = {
  DESCRIPTOR_NAMES,
  JAR_RELATIVES,
  findProjectRootForScm,
  resolveAssetsDirForProject,
  packageFromType,
  normalizeDescriptor,
  parseDescriptorText,
  loadExternalComponents,
  addExtension,
  toPosix,
};
