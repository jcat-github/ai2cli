#!/usr/bin/env node
'use strict';

// Phase 0 round-trip verifier.
//
// Copies a project to a temporary directory and drives the CLI through:
//   validate -> lint -> export -> export -> import -> validate imported
// The two exports must produce byte-identical deterministic .aia archives
// (matching SHA-256). The source project is never modified and all temporary
// directories are removed before exit.
//
// Usage: node scripts/verify-roundtrip.js [--project <dir>] [--help]

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const CLI = path.join(REPO_ROOT, 'bin', 'ai2cli.js');
const DEFAULT_PROJECT = path.join(REPO_ROOT, 'examples', 'sample-project');
const CLI_TIMEOUT_MS = 120000;
const MAX_OUTPUT_CHARS = 4000;

function helpText() {
  return [
    'Usage: node scripts/verify-roundtrip.js [options]',
    '',
    'Copies a project to a temp dir, runs validate/lint/export/import via the',
    'ai2cli CLI, exports the same project twice, and fails unless both .aia files',
    'have the same SHA-256 checksum. The source project is never modified.',
    '',
    'Options:',
    '  --project <dir>  Project directory to copy (default: examples/sample-project)',
    '  --help           Show this help',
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
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--project':
        options.project = takeValue(arg, argv, i++);
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function clip(value) {
  const text = String(value || '').trim();
  if (text.length <= MAX_OUTPUT_CHARS) {
    return text;
  }
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n...[truncated ${text.length - MAX_OUTPUT_CHARS} chars]`;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function runCli(args, options = {}) {
  const label = options.label || `ai2cli ${args[0]}`;
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    cwd: options.cwd || REPO_ROOT,
    timeout: CLI_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${label} failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const status = result.status === null ? result.signal || 'unknown' : result.status;
    const output = [result.stderr, result.stdout].filter(Boolean).join('\n');
    throw new Error(
      `${label} exited with status ${status}${output.trim() ? `:\n${clip(output)}` : ''}`
    );
  }
  return result;
}

function runJsonStep(args, options = {}) {
  const result = runCli(args, options);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (err) {
    throw new Error(
      `${options.label || `ai2cli ${args[0]}`} did not print valid JSON: ${clip(result.stdout)}`
    );
  }
  if (!parsed || parsed.ok !== true) {
    throw new Error(
      `${options.label || `ai2cli ${args[0]}`} reported ok=${parsed && parsed.ok}`
    );
  }
  return parsed;
}

async function runRoundtrip(options = {}) {
  const projectSource = path.resolve(options.project || DEFAULT_PROJECT);
  let sourceStat;
  try {
    sourceStat = fs.statSync(projectSource);
  } catch (_) {
    throw new Error(`Project directory not found: ${projectSource}`);
  }
  if (!sourceStat.isDirectory()) {
    throw new Error(`Project path is not a directory: ${projectSource}`);
  }

  const log = options.log || ((line) => process.stdout.write(`${line}\n`));
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-roundtrip-'));
  try {
    const project = path.join(workRoot, 'project');
    fs.cpSync(projectSource, project, { recursive: true });
    log(`roundtrip: copied ${projectSource} to a temporary project`);

    runJsonStep(['validate', project, '--json'], { label: 'roundtrip validate' });
    log('roundtrip: validate OK');

    runJsonStep(['lint', project, '--json'], { label: 'roundtrip lint' });
    log('roundtrip: lint OK');

    const exports = [];
    for (const index of [1, 2]) {
      const outPath = path.join(workRoot, `export-${index}.aia`);
      runCli(['export', project, '--out', outPath], {
        label: `roundtrip export #${index}`,
      });
      if (!fs.existsSync(outPath)) {
        throw new Error(`roundtrip export #${index} did not create ${outPath}`);
      }
      const buffer = fs.readFileSync(outPath);
      if (buffer.length === 0) {
        throw new Error(`roundtrip export #${index} produced an empty .aia`);
      }
      const digest = sha256(buffer);
      exports.push({ path: outPath, bytes: buffer.length, sha256: digest });
      log(`roundtrip: export #${index} OK sha256=${digest} bytes=${buffer.length}`);
    }

    if (exports[0].sha256 !== exports[1].sha256) {
      throw new Error(
        `deterministic .aia check failed: export #1 sha256=${exports[0].sha256} ` +
          `!= export #2 sha256=${exports[1].sha256}`
      );
    }
    log(`roundtrip: deterministic .aia OK sha256=${exports[0].sha256}`);

    const imported = path.join(workRoot, 'imported');
    runCli(['import', exports[0].path, '--out', imported], {
      label: 'roundtrip import',
    });
    log('roundtrip: import OK');

    runJsonStep(['validate', imported, '--json'], {
      label: 'roundtrip validate imported project',
    });
    log('roundtrip: validate imported project OK');

    log(`roundtrip: PASS (deterministic .aia sha256=${exports[0].sha256})`);
    return {
      ok: true,
      project: projectSource,
      validate: true,
      lint: true,
      deterministic: true,
      exportSha256: exports[0].sha256,
      exportBytes: exports[0].bytes,
      exports: exports.map((entry) => ({ bytes: entry.bytes, sha256: entry.sha256 })),
      import: true,
      importedValidate: true,
    };
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`verify-roundtrip: ${err.message}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return 0;
  }
  try {
    await runRoundtrip(options);
    return 0;
  } catch (err) {
    process.stderr.write(`roundtrip: FAIL: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  });
}

module.exports = {
  parseArgs,
  runRoundtrip,
  main,
  helpText,
  DEFAULT_PROJECT,
};
