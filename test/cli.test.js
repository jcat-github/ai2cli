'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

test('CLI --version reports the pinned upstream commit', () => {
  const result = runCli(['--version']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ai2cli 0\.1\.0/);
  assert.match(result.stdout, /7109052d8fd0dac78c54d3bf711e00d787ea04ce/);
});

test('CLI --help prints usage', () => {
  const result = runCli(['--help']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /generate-yail/);
  assert.match(result.stdout, /--package/);
});

test('CLI generates Screen1.yail from a project directory using project.properties', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-cli-'));
  const project = path.join(tmp, 'sample-project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  // Remove any checked-in generated YAIL so the test proves the CLI writes it.
  const outPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.yail');
  fs.rmSync(outPath, { force: true });

  const result = runCli(['generate-yail', project]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Generated/);
  assert.match(result.stdout, /runtime: linkedom/);
  assert.match(result.stdout, /package: com\.example\.clock\.Screen1/);
  assert.ok(fs.existsSync(outPath));
  const code = fs.readFileSync(outPath, 'utf8');
  assert.match(code, /\(define-form com\.example\.clock\.Screen1 Screen1 #f\)/);
  assert.match(code, /\(define-event Button1 Click\(\)/);
});

test('CLI resolves a screen name under --root', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-cli-root-'));
  const project = path.join(tmp, 'sample-project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  const outPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.yail');
  fs.rmSync(outPath, { force: true });

  const result = runCli(['generate-yail', 'Screen1', '--root', project]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(outPath));
});

test('CLI fails clearly when .bky is missing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-cli-nobky-'));
  const scmPath = path.join(tmp, 'Screen1.scm');
  fs.writeFileSync(
    scmPath,
    '#|\n$JSON\n' +
      JSON.stringify({
        YaVersion: '76',
        Source: 'Form',
        Properties: {
          $Name: 'Screen1',
          $Type: 'Form',
          $Version: '10',
          Uuid: '0',
          Title: 'Screen1',
        },
      }) +
      '\n|#'
  );
  const result = runCli(['generate-yail', scmPath, '--package', 'fakepackagename']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Blocks file not found/);
});
