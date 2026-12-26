'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateProject } = require('./validate');
const { exportAia, formatValidationFailures } = require('./archive');
const { parseJavaProperties } = require('./properties');
const { parseScm } = require('./scm');
const { getMainScreenName, projectConfigErrors } = require('./project-config');
const { createZip, readZip } = require('./zip');
const { detectJava } = require('./tool-detect');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_TOOLCHAIN_DIR = path.join(REPO_ROOT, '.toolchain', 'buildserver');
const DEFAULT_DEX_CACHE_DIR = path.join(REPO_ROOT, '.toolchain', 'dex-cache');
const MAIN_CLASS = 'com.google.appinventor.buildserver.Main';
const KEYSTORE_ENTRY = 'android.keystore';
const SUPPORTED_EXTENSIONS = new Set(['apk', 'aab']);

function safeProjectFileName(name) {
  const base = String(name === undefined || name === null ? '' : name)
    .replace(/[\0\\/]+/g, '_')
    .replace(/^\.+/, '_')
    .trim();
  return base || 'app';
}

function resolveJava(options = {}) {
  const explicit = options.javaPath || process.env.AI2CLI_JAVA;
  if (explicit) {
    return explicit;
  }
  const detected = detectJava({ env: process.env });
  if (detected.found) {
    return detected.path;
  }
  if (process.env.JAVA_HOME) {
    const executable = process.platform === 'win32' ? 'java.exe' : 'java';
    const candidate = path.join(process.env.JAVA_HOME, 'bin', executable);
    throw new Error(
      `JAVA_HOME is set to "${process.env.JAVA_HOME}" but "${candidate}" was not found. ` +
        'Install a JDK 11 or 17, or point JAVA_HOME at a valid JDK (or set AI2CLI_JAVA to the java executable).'
    );
  }
  return process.platform === 'win32' ? 'java.exe' : 'java';
}

function resolveToolchain(options = {}) {
  const dir = path.resolve(
    options.toolchainDir || process.env.AI2CLI_TOOLCHAIN || DEFAULT_TOOLCHAIN_DIR
  );
  const libDir = path.join(dir, 'run', 'lib');
  const mainJar = path.join(libDir, 'BuildServer.jar');
  if (!fs.existsSync(mainJar)) {
    throw new Error(
      [
        `Buildserver toolchain not found (missing ${mainJar}).`,
        'Provision it once (network is used only for that provisioning step):',
        '  bash scripts/provision-buildserver.sh',
        'Provisioning requires a JDK 17 and Apache Ant 1.10+.',
        'Alternatively pass --toolchain <dir> or set AI2CLI_TOOLCHAIN.',
      ].join('\n')
    );
  }
  return { dir, libDir, mainJar, java: resolveJava(options) };
}

function buildMainArgs(options = {}) {
  const ext = options.ext || 'apk';
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported build extension "${ext}" (expected apk or aab)`);
  }
  const args = [
    '--inputZipFile',
    String(options.inputZipFile),
    '--userName',
    String(options.userName || 'ai2cli'),
    '--outputDir',
    String(options.outputDir),
    '--ext',
    ext,
  ];
  if (options.dexCacheDir) {
    args.push('--dexCacheDir', String(options.dexCacheDir));
  }
  return args;
}

function buildJavaCommand(options = {}) {
  const libDir = path.join(options.toolchainDir, 'run', 'lib');
  let classpath = path.join(libDir, '*');
  if (options.sdkClasspathDir) {
    classpath += `${path.delimiter}${path.resolve(options.sdkClasspathDir)}`;
  }
  return {
    java: options.javaPath,
    args: [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      '-cp',
      classpath,
      MAIN_CLASS,
      ...buildMainArgs(options),
    ],
  };
}

function buildChildEnv(javaPath, extraEnv) {
  const env = { ...process.env, ...(extraEnv || {}) };
  if (typeof javaPath === 'string' && path.isAbsolute(javaPath)) {
    // Follow symlinks (e.g. /usr/bin/java -> /usr/lib/jvm/.../bin/java) so
    // JAVA_HOME points at the actual JDK root rather than /usr.
    let resolved = javaPath;
    try {
      resolved = fs.realpathSync(javaPath);
    } catch (_) {
      resolved = javaPath;
    }
    const binDir = path.dirname(resolved);
    env.JAVA_HOME = path.dirname(binDir);
    env.PATH = `${binDir}${path.delimiter}${env.PATH || ''}`;
  }
  return env;
}

function defaultRunner(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    env: options.env,
    cwd: options.cwd,
  });
}

function sanitizeOutput(text) {
  return String(text || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

function inspectAiaArchive(aiaPath) {
  let buffer;
  try {
    buffer = fs.readFileSync(aiaPath);
  } catch (err) {
    throw new Error(`Build input archive not found or unreadable: ${aiaPath} (${err.message})`);
  }
  let entries;
  try {
    entries = readZip(buffer);
  } catch (err) {
    throw new Error(`Invalid .aia archive ${aiaPath}: ${err.message}`);
  }
  const fileEntries = entries.filter((entry) => !entry.isDirectory);
  const names = new Set(fileEntries.map((entry) => entry.name));
  const propertiesEntry = fileEntries.find(
    (entry) => entry.name === 'youngandroidproject/project.properties'
  );
  if (!propertiesEntry) {
    throw new Error('Invalid .aia archive: missing youngandroidproject/project.properties');
  }
  const properties = parseJavaProperties(propertiesEntry.data.toString('utf8'));
  if (!properties.name) {
    throw new Error('Invalid .aia archive: project.properties is missing "name"');
  }
  if (!properties.main) {
    throw new Error('Invalid .aia archive: project.properties is missing "main"');
  }
  const yailFiles = [...names].filter(
    (name) => name.startsWith('src/') && /\.yail$/i.test(name)
  );
  if (yailFiles.length === 0) {
    throw new Error(
      'Invalid .aia archive: no generated .yail files found under src/. ' +
        'The buildserver compiles .yail, not .scm/.bky; create a buildable archive with ' +
        '"ai2cli export <project-dir> --out <file.aia>" or pass the project directory to "ai2cli build".'
    );
  }
  const mainScreenName = getMainScreenName(properties);
  for (const entry of fileEntries) {
    if (!entry.name.startsWith('src/') || !/\.scm$/i.test(entry.name)) {
      continue;
    }
    let parsed;
    try {
      parsed = parseScm(entry.data.toString('utf8'));
    } catch (err) {
      throw new Error(`Invalid .aia archive: cannot parse ${entry.name}: ${err.message}`);
    }
    const configErrors = projectConfigErrors({
      formProperties: parsed.formObject.Properties,
      properties,
      screenLabel: entry.name,
      propertiesLabel: 'youngandroidproject/project.properties',
      mainScreen: parsed.formName === mainScreenName,
    });
    if (configErrors.length > 0) {
      throw new Error(`Invalid .aia archive: ${configErrors[0]}`);
    }
  }
  return { buffer, projectName: properties.name, main: properties.main, yailFiles };
}

function readKeystore(keystorePath) {
  const resolved = path.resolve(keystorePath);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    throw new Error(`Keystore not found: ${keystorePath}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Keystore path is not a file: ${keystorePath}`);
  }
  return fs.readFileSync(resolved);
}

function injectKeystore(aiaBuffer, keystoreData) {
  const entries = readZip(aiaBuffer)
    .filter((entry) => !entry.isDirectory && entry.name !== KEYSTORE_ENTRY)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  entries.push({ name: KEYSTORE_ENTRY, data: keystoreData });
  return createZip(entries);
}

function moveFile(fromPath, toPath) {
  try {
    fs.renameSync(fromPath, toPath);
  } catch (err) {
    if (err.code !== 'EXDEV') {
      throw err;
    }
    fs.copyFileSync(fromPath, toPath);
    fs.unlinkSync(fromPath);
  }
}

function resolveOutputPath(options, projectName, ext) {
  const defaultFilename = `${safeProjectFileName(projectName)}.${ext}`;
  const baseCwd = options.cwd ? path.resolve(options.cwd) : process.cwd();
  if (!options.outPath) {
    return path.resolve(baseCwd, defaultFilename);
  }
  const raw = String(options.outPath);
  const resolved = path.resolve(baseCwd, raw);
  let isDirectory = raw.endsWith('/') || raw.endsWith(path.sep);
  try {
    isDirectory = isDirectory || fs.statSync(resolved).isDirectory();
  } catch (_) {
    // Output does not exist yet; treat as a file path.
  }
  return isDirectory ? path.join(resolved, defaultFilename) : resolved;
}

/**
 * Compile a local App Inventor project directory or prepacked .aia into a
 * signed .apk/.aab using the staged upstream Java buildserver, offline.
 */
async function buildProject(options = {}) {
  const startedAt = Date.now();
  if (!options.target) {
    throw new Error('build requires a project directory or .aia archive');
  }
  const ext = options.ext || 'apk';
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported build extension "${ext}" (expected apk or aab)`);
  }
  const target = path.resolve(options.target);
  let targetStat;
  try {
    targetStat = fs.statSync(target);
  } catch (_) {
    throw new Error(`Build target not found: ${options.target}`);
  }

  const log = typeof options.log === 'function' ? options.log : () => {};
  const runner = options.runner || defaultRunner;
  const tmpRoot = options.tmpRoot ? path.resolve(options.tmpRoot) : os.tmpdir();
  fs.mkdirSync(tmpRoot, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(tmpRoot, 'ai2cli-build-'));
  const inputDir = path.join(workDir, 'input');
  const outputDir = path.join(workDir, 'output');
  fs.mkdirSync(inputDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });

  try {
    const keystoreData = options.keystorePath ? readKeystore(options.keystorePath) : null;
    let inputType;
    let projectName;
    let inputZipFile;
    let screens;
    let yailMode;

    if (targetStat.isDirectory()) {
      inputType = 'project';
      log(`Validating ${target}...`);
      const validation = await validateProject({
        target,
        runtime: options.runtime,
        verbose: options.verbose,
      });
      if (!validation.ok) {
        throw new Error(
          `Project validation failed:\n${formatValidationFailures(validation.errors)}`
        );
      }
      projectName = validation.properties && validation.properties.name;
      if (!projectName) {
        throw new Error('Project properties are missing "name"');
      }
      screens = validation.screens.length;
      const safeName = safeProjectFileName(projectName);
      const exportPath = path.join(inputDir, `${safeName}.aia`);
      log('Exporting temporary .aia with fresh app-mode YAIL (forRepl=false)...');
      await exportAia({
        projectDir: target,
        outPath: exportPath,
        runtime: options.runtime,
        verbose: options.verbose,
      });
      let aiaBuffer = fs.readFileSync(exportPath);
      if (keystoreData) {
        aiaBuffer = injectKeystore(aiaBuffer, keystoreData);
      }
      inputZipFile = path.join(inputDir, `${safeName}.aia`);
      fs.writeFileSync(inputZipFile, aiaBuffer);
      yailMode = 'fresh app-mode (forRepl=false)';
    } else if (targetStat.isFile() && /\.aia$/i.test(target)) {
      inputType = 'aia';
      const info = inspectAiaArchive(target);
      projectName = info.projectName;
      if (keystoreData) {
        const injected = injectKeystore(info.buffer, keystoreData);
        inputZipFile = path.join(inputDir, `${safeProjectFileName(projectName)}.aia`);
        fs.writeFileSync(inputZipFile, injected);
      } else {
        inputZipFile = target;
      }
      yailMode = 'from input .aia';
    } else {
      throw new Error(`Build target must be a project directory or .aia archive: ${options.target}`);
    }

    const toolchain = resolveToolchain(options);
    const javaPath = toolchain.java;
    const dexCacheDir = path.resolve(
      options.dexCacheDir ||
        process.env.AI2CLI_DEX_CACHE ||
        DEFAULT_DEX_CACHE_DIR
    );
    fs.mkdirSync(dexCacheDir, { recursive: true });

    const outPath = resolveOutputPath(options, projectName, ext);
    const command = buildJavaCommand({
      toolchainDir: toolchain.dir,
      javaPath,
      inputZipFile,
      outputDir,
      ext,
      userName: options.userName || 'ai2cli',
      dexCacheDir,
      sdkClasspathDir: options.sdkClasspathDir,
    });
    const env = buildChildEnv(javaPath, options.env);
    log(`Running buildserver (${ext}) with ${javaPath}...`);

    let runResult;
    try {
      runResult = await runner(command.java, command.args, {
        env,
        cwd: options.cwd ? path.resolve(options.cwd) : process.cwd(),
      });
    } catch (err) {
      runResult = { error: err };
    }
    if (options.verbose) {
      if (runResult && runResult.stdout) log(runResult.stdout);
      if (runResult && runResult.stderr) log(runResult.stderr);
    }
    if (!runResult) {
      throw new Error('Buildserver runner returned no result');
    }
    if (runResult.error) {
      if (runResult.error.code === 'ENOENT') {
        throw new Error(
          `Java runtime not found (tried "${javaPath}"). Install a JDK 11 or 17, ` +
            'set JAVA_HOME, or set AI2CLI_JAVA to the java executable. ' +
            'Provisioning scripts/provision-buildserver.sh also needs JDK and Ant.'
        );
      }
      throw new Error(`Failed to start buildserver JVM: ${runResult.error.message}`);
    }
    if (runResult.status !== 0) {
      const output = sanitizeOutput(
        [runResult.stdout || '', runResult.stderr || ''].filter(Boolean).join('\n')
      );
      const tail = output.trim().split(/\r?\n/).filter(Boolean).slice(-60).join('\n');
      const status = runResult.status === null ? runResult.signal || 'unknown' : runResult.status;
      throw new Error(`Buildserver failed (exit ${status}).${tail ? `\n${tail}` : ''}`);
    }

    const extensionPattern = new RegExp(`\\.${ext}$`, 'i');
    const artifacts = fs
      .readdirSync(outputDir)
      .filter((name) => extensionPattern.test(name))
      .sort();
    if (artifacts.length === 0) {
      throw new Error(
        `Buildserver reported success but produced no .${ext} artifact in its output directory.`
      );
    }
    if (artifacts.length > 1) {
      throw new Error(
        `Buildserver produced multiple .${ext} artifacts: ${artifacts.join(', ')}`
      );
    }
    const artifactPath = path.join(outputDir, artifacts[0]);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    moveFile(artifactPath, outPath);
    const stat = fs.statSync(outPath);

    return {
      ok: true,
      outPath,
      bytes: stat.size,
      ext,
      projectName,
      inputType,
      inputPath: target,
      yailMode,
      screens,
      artifactName: artifacts[0],
      dexCacheDir,
      keystore: options.keystorePath
        ? 'provided keystore injected as android.keystore'
        : 'ephemeral debug keystore generated inside temporary output',
      durationMs: Date.now() - startedAt,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

module.exports = {
  DEFAULT_TOOLCHAIN_DIR,
  DEFAULT_DEX_CACHE_DIR,
  SUPPORTED_EXTENSIONS,
  buildProject,
  buildMainArgs,
  buildJavaCommand,
  resolveToolchain,
  inspectAiaArchive,
  resolveOutputPath,
};
