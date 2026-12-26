#!/usr/bin/env node
'use strict';

// Phase 0 verifier for the lightweight-build work.
//
// Builds a copy of a real App Inventor project with the configured toolchain and
// prints a JSON report: toolchain size, build duration, artifact bytes/entries,
// and optional Android tool checks (apksigner, zipalign, aapt2, bundletool).
// The project in the repository is never modified.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const {
  buildProject,
  DEFAULT_TOOLCHAIN_DIR,
} = require('../src/build');
const { detectJava } = require('../src/tool-detect');
const { readZip } = require('../src/zip');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_PROJECT = path.join(REPO_ROOT, 'examples', 'sample-project');
const SUPPORTED_EXTENSIONS = new Set(['apk', 'aab']);
const MAX_OUTPUT_CHARS = 12000;

function helpText() {
  return [
    'Usage: node scripts/verify-build.js [options]',
    '',
    'Builds a copy of a project and prints a JSON verification report.',
    '',
    'Options:',
    '  --project <dir>       Project directory to copy (default: examples/sample-project)',
    '  --ext <apk|aab>       Artifact format (default: apk)',
    '  --toolchain <dir>     Buildserver toolchain directory',
    '  --java <path>         Java executable',
    '  --dex-cache <dir>     DEX cache directory',
    '  --android-tools <dir> Directory containing apksigner.jar, bundletool.jar,',
    '                        and <platform>/aapt2 and <platform>/zipalign',
    '  --sdk-classpath <dir> External SDK resource classpath directory containing',
    '                        files/android.jar and tools/** for a split OSS toolchain',
    '  --skip-if-unavailable Exit 0 with a skip report when the toolchain/Java is missing',
    '  --verbose             Print build logs to stderr',
    '  --help                Show this help',
  ].join('\n');
}

function takeValue(arg, argv, index) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${arg} requires a value`);
  }
  return value;
}

function parseArgs(argv) {
  const options = {
    project: DEFAULT_PROJECT,
    ext: 'apk',
    toolchainDir: undefined,
    javaPath: undefined,
    dexCacheDir: undefined,
    androidToolsDir: undefined,
    sdkClasspathDir: undefined,
    skipIfUnavailable: false,
    verbose: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--project':
        options.project = takeValue(arg, argv, i++);
        break;
      case '--ext':
        options.ext = takeValue(arg, argv, i++);
        break;
      case '--toolchain':
        options.toolchainDir = takeValue(arg, argv, i++);
        break;
      case '--java':
        options.javaPath = takeValue(arg, argv, i++);
        break;
      case '--dex-cache':
        options.dexCacheDir = takeValue(arg, argv, i++);
        break;
      case '--android-tools':
        options.androidToolsDir = takeValue(arg, argv, i++);
        break;
      case '--sdk-classpath':
        options.sdkClasspathDir = takeValue(arg, argv, i++);
        break;
      case '--skip-if-unavailable':
        options.skipIfUnavailable = true;
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!SUPPORTED_EXTENSIONS.has(options.ext)) {
    throw new Error(`Unsupported extension "${options.ext}" (expected apk or aab)`);
  }
  return options;
}

function directoryStats(dir) {
  const result = { exists: false, bytes: 0, files: 0 };
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch (_) {
    return result;
  }
  if (!stat.isDirectory()) {
    result.exists = true;
    if (stat.isFile()) {
      result.bytes = stat.size;
      result.files = 1;
    }
    return result;
  }
  result.exists = true;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const fileStat = fs.statSync(fullPath);
          result.bytes += fileStat.size;
          result.files += 1;
        } catch (_) {
          // Ignore files that disappear while measuring.
        }
      }
    }
  }
  return result;
}

function toolchainStats(toolchainDir) {
  const total = directoryStats(toolchainDir);
  return {
    path: toolchainDir,
    exists: total.exists,
    bytes: total.bytes,
    files: total.files,
    runLib: directoryStats(path.join(toolchainDir, 'run', 'lib')),
    tools: directoryStats(path.join(toolchainDir, 'tools')),
  };
}

function artifactEntries(buffer) {
  return readZip(buffer)
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, bytes: entry.data.length }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch (_) {
    return false;
  }
}

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (candidate && isFile(candidate)) {
      return candidate;
    }
  }
  return null;
}

function platformToolDir() {
  if (process.platform === 'win32') {
    return 'windows';
  }
  if (process.platform === 'darwin') {
    return 'mac';
  }
  return 'linux';
}

function findInToolsRoot(root) {
  if (!root || !fs.existsSync(root)) {
    return null;
  }
  const platform = platformToolDir();
  const executableSuffix = process.platform === 'win32' ? '.exe' : '';
  const binaryDirs = [path.join(root, platform), root];
  const findBinary = (name) =>
    firstExisting(
      binaryDirs.flatMap((dir) => [
        path.join(dir, name + executableSuffix),
        path.join(dir, name),
      ])
    );
  const findJar = (name) =>
    firstExisting([
      path.join(root, name),
      path.join(root, 'lib', name),
      path.join(root, platform, name),
      path.join(root, platform, 'lib', name),
    ]);

  const tools = {
    root,
    aapt2: findBinary('aapt2'),
    zipalign: findBinary('zipalign'),
    apksigner: findJar('apksigner.jar'),
    bundletool: findJar('bundletool.jar'),
  };
  if (!tools.aapt2 && !tools.zipalign && !tools.apksigner && !tools.bundletool) {
    return null;
  }
  return tools;
}

function findAndroidTools(toolchainDir, options = {}) {
  const roots = [];
  if (options.androidToolsDir) {
    roots.push(path.resolve(options.androidToolsDir));
  }
  roots.push(path.join(path.resolve(toolchainDir), 'tools'));
  for (const root of roots) {
    const tools = findInToolsRoot(root);
    if (tools) {
      return tools;
    }
  }
  return null;
}

function clipOutput(value) {
  const text = String(value || '');
  if (text.length <= MAX_OUTPUT_CHARS) {
    return text;
  }
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n...[truncated ${text.length - MAX_OUTPUT_CHARS} chars]`;
}

function runCheck(name, command, args, options = {}) {
  const timeout = options.timeout || 180000;
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout,
  });
  const ok = !result.error && result.status === 0;
  return {
    name,
    ok,
    status: result.status,
    signal: result.signal || null,
    error: result.error ? result.error.message : null,
    stdout: clipOutput(result.stdout),
    stderr: clipOutput(result.stderr),
  };
}

function skippedCheck(name, reason) {
  return { name, ok: true, skipped: true, reason };
}

function verifyArtifact(options) {
  const { artifactPath, ext, javaPath, tools } = options;
  if (!tools) {
    return {
      available: false,
      ok: true,
      skipped: true,
      reason:
        'Android tools not found under the toolchain tools/ directory or --android-tools',
      tools: null,
      checks: [],
    };
  }

  const checks = [];
  if (ext === 'apk') {
    if (tools.apksigner) {
      checks.push(
        runCheck('apksigner verify', javaPath, [
          '-jar',
          tools.apksigner,
          'verify',
          '--verbose',
          artifactPath,
        ])
      );
    } else {
      checks.push(skippedCheck('apksigner verify', 'apksigner.jar not found'));
    }

    if (tools.zipalign) {
      checks.push(runCheck('zipalign check', tools.zipalign, ['-c', '4', artifactPath]));
    } else {
      checks.push(skippedCheck('zipalign check', 'zipalign not found'));
    }

    if (tools.aapt2) {
      checks.push(runCheck('aapt2 dump badging', tools.aapt2, ['dump', 'badging', artifactPath]));
    } else {
      checks.push(skippedCheck('aapt2 dump badging', 'aapt2 not found'));
    }
  } else {
    checks.push(
      skippedCheck('apksigner verify', 'Applies to APK artifacts, not AAB')
    );
    checks.push(skippedCheck('zipalign check', 'Applies to APK artifacts, not AAB'));
    checks.push(skippedCheck('aapt2 dump badging', 'Applies to APK artifacts, not AAB'));

    if (tools.bundletool) {
      checks.push(
        runCheck('bundletool validate', javaPath, [
          '-jar',
          tools.bundletool,
          'validate',
          '--bundle',
          artifactPath,
        ])
      );
    } else {
      checks.push(skippedCheck('bundletool validate', 'bundletool.jar not found'));
    }
  }

  return {
    available: true,
    ok: checks.every((check) => check.skipped || check.ok),
    skipped: false,
    tools: {
      root: tools.root,
      aapt2: tools.aapt2,
      zipalign: tools.zipalign,
      apksigner: tools.apksigner,
      bundletool: tools.bundletool,
    },
    checks,
  };
}

function javaVersion(javaPath) {
  const result = spawnSync(javaPath, ['-version'], { encoding: 'utf8' });
  if (result.error) {
    return null;
  }
  const text = `${result.stderr || ''}\n${result.stdout || ''}`.trim();
  return text ? text.split(/\r?\n/)[0] : null;
}

function resolveJavaInfo(options) {
  if (options.javaPath) {
    const exists = isFile(options.javaPath);
    return {
      path: options.javaPath,
      source: 'explicit',
      found: exists || !path.isAbsolute(options.javaPath),
      missingFile: path.isAbsolute(options.javaPath) && !exists,
    };
  }
  return detectJava({ env: process.env });
}

function resolveToolchainDir(options) {
  return path.resolve(
    options.toolchainDir || process.env.AI2CLI_TOOLCHAIN || DEFAULT_TOOLCHAIN_DIR
  );
}

async function runVerifier(options) {
  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return 0;
  }

  const toolchainDir = resolveToolchainDir(options);
  const toolchain = toolchainStats(toolchainDir);
  const mainJar = path.join(toolchainDir, 'run', 'lib', 'BuildServer.jar');
  const toolchainReady = isFile(mainJar);
  const javaInfo = resolveJavaInfo(options);
  const javaReady = Boolean(javaInfo.found);

  if (!toolchainReady || !javaReady) {
    const reasons = [];
    if (!toolchainReady) {
      reasons.push(`buildserver toolchain missing at ${mainJar}`);
    }
    if (!javaReady) {
      reasons.push(`Java runtime unavailable at ${javaInfo.path}`);
    }
    const report = {
      ok: false,
      skipped: true,
      reason: reasons.join('; '),
      ext: options.ext,
      project: path.resolve(options.project),
      toolchain: {
        ...toolchain,
        ready: toolchainReady,
      },
      java: {
        path: javaInfo.path,
        source: javaInfo.source,
        found: javaInfo.found,
      },
    };
    if (options.skipIfUnavailable) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      return 0;
    }
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 1;
  }

  const projectSource = path.resolve(options.project);
  if (!fs.existsSync(projectSource)) {
    throw new Error(`Project directory not found: ${options.project}`);
  }

  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-verify-'));
  const projectCopy = path.join(workRoot, 'project');
  const scratchRoot = path.join(workRoot, 'scratch');
  const outPath = path.join(workRoot, `artifact.${options.ext}`);
  fs.mkdirSync(scratchRoot, { recursive: true });
  fs.cpSync(projectSource, projectCopy, { recursive: true });

  try {
    const build = await buildProject({
      target: projectCopy,
      ext: options.ext,
      outPath,
      toolchainDir,
      javaPath: javaInfo.path,
      dexCacheDir: options.dexCacheDir ? path.resolve(options.dexCacheDir) : undefined,
      sdkClasspathDir: options.sdkClasspathDir ? path.resolve(options.sdkClasspathDir) : undefined,
      tmpRoot: scratchRoot,
      log: (message) => {
        if (options.verbose) {
          process.stderr.write(`[verify-build] ${message}\n`);
        }
      },
      verbose: options.verbose,
    });

    const artifactBuffer = fs.readFileSync(outPath);
    const tools = findAndroidTools(toolchainDir, {
      androidToolsDir: options.androidToolsDir,
    });
    const verification = verifyArtifact({
      artifactPath: outPath,
      ext: options.ext,
      javaPath: javaInfo.path,
      tools,
    });

    const report = {
      ok: Boolean(build.ok) && verification.ok,
      skipped: false,
      generatedAt: new Date().toISOString(),
      ext: options.ext,
      project: projectSource,
      toolchain: {
        ...toolchain,
        ready: true,
      },
      java: {
        path: javaInfo.path,
        source: javaInfo.source,
        found: javaInfo.found,
        version: javaVersion(javaInfo.path),
      },
      build: {
        durationMs: build.durationMs,
        artifactName: build.artifactName,
        bytes: artifactBuffer.length,
        sha256: sha256(artifactBuffer),
        entries: artifactEntries(artifactBuffer),
        screens: build.screens,
        inputType: build.inputType,
        yailMode: build.yailMode,
        dexCacheDir: build.dexCacheDir,
      },
      verification,
    };

    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return report.ok ? 0 : 1;
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`verify-build: ${err.message}\n`);
    return 1;
  }
  return runVerifier(options).catch((err) => {
    const report = {
      ok: false,
      skipped: false,
      error: err.message,
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 1;
  });
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  });
}

module.exports = {
  parseArgs,
  directoryStats,
  toolchainStats,
  artifactEntries,
  findAndroidTools,
  verifyArtifact,
  runVerifier,
  main,
  helpText,
};
