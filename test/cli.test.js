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

test('CLI per-command help covers preview/tree options without unrelated flags', () => {
  const preview = runCli(['help', 'preview']);
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /Usage: ai2cli preview/);
  for (const flag of ['--port', '--lan', '--usb', '--no-watch', '--companion-url']) {
    assert.match(preview.stdout, new RegExp(flag));
  }
  for (const flag of ['--keystore', '--aia', '--no-yail', '--repl', '--json', '--strict']) {
    assert.doesNotMatch(preview.stdout, new RegExp(flag));
  }

  const previewFlagHelp = runCli(['preview', '--help']);
  assert.equal(previewFlagHelp.status, 0, previewFlagHelp.stderr);
  assert.equal(previewFlagHelp.stdout.trim(), preview.stdout.trim());

  const treeHelp = runCli(['tree', '--help']);
  assert.equal(treeHelp.status, 0, treeHelp.stderr);
  assert.match(treeHelp.stdout, /--summary/);
  assert.match(treeHelp.stdout, /--depth/);
  assert.match(treeHelp.stdout, /--no-props/);

  const globalHelp = runCli(['--help']);
  assert.equal(globalHelp.status, 0, globalHelp.stderr);
  assert.match(globalHelp.stdout, /generate-yail/);
});

test('CLI unknown command prints concise suggestions instead of full usage', () => {
  const typo = runCli(['tre']);
  assert.notEqual(typo.status, 0);
  assert.equal(typo.stdout.trim(), '');
  assert.match(typo.stderr, /^ai2cli: Unknown command: tre/m);
  assert.match(typo.stderr, /Did you mean: tree\?/);
  assert.match(typo.stderr, /ai2cli help <command>/);
  assert.doesNotMatch(typo.stderr, /Usage:/);
  assert.doesNotMatch(typo.stderr, /Symlink policy:/);

  const aliasTypo = runCli(['chek']);
  assert.notEqual(aliasTypo.status, 0);
  assert.match(aliasTypo.stderr, /Did you mean: check\?/);
});

test('CLI unknown command without a close match lists compact commands', () => {
  const result = runCli(['zzzzzz']);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout.trim(), '');
  assert.match(result.stderr, /^ai2cli: Unknown command: zzzzzz/m);
  assert.doesNotMatch(result.stderr, /Did you mean/);
  assert.match(result.stderr, /Commands: init, add-screen, add-asset, add-extension, compile, fmt, tree/);
  assert.match(result.stderr, /tree.*validate.*help/);
  assert.match(result.stderr, /Aliases: check=validate, inspect=tree/);
  assert.match(result.stderr, /Run 'ai2cli help' for all commands or 'ai2cli help <command>' for details\./);
  assert.doesNotMatch(result.stderr, /Usage:/);
  assert.ok(result.stderr.trim().split('\n').length <= 4);
});

test('CLI help with an unknown command is concise and suggests close commands', () => {
  const result = runCli(['help', 'tres']);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout.trim(), '');
  assert.match(result.stderr, /^ai2cli: Unknown command: tres/m);
  assert.match(result.stderr, /Did you mean: tree\?/);
  assert.match(result.stderr, /ai2cli help <command>/);
  assert.doesNotMatch(result.stderr, /Usage:/);
});

test('CLI unknown command with --help is concise instead of printing global usage', () => {
  const result = runCli(['frobnicate', '--help']);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout.trim(), '');
  assert.match(result.stderr, /^ai2cli: Unknown command: frobnicate/m);
  assert.match(result.stderr, /Commands: init, add-screen/);
  assert.match(result.stderr, /ai2cli help <command>/);
  assert.doesNotMatch(result.stderr, /Usage:/);
});

test('validate --json is structured and --quiet suppresses success output', () => {
  const jsonResult = runCli(['validate', SAMPLE, '--json']);
  assert.equal(jsonResult.status, 0, jsonResult.stderr);
  const data = JSON.parse(jsonResult.stdout);
  assert.equal(data.ok, true);
  assert.deepEqual(data.errors, []);
  assert.equal(data.screens.length, 1);
  assert.equal(data.screens[0].name, 'Screen1');
  assert.equal(data.screens[0].componentCount, 6);
  assert.equal('yail' in data.screens[0], false);

  const quietClean = runCli(['validate', SAMPLE, '--quiet']);
  assert.equal(quietClean.status, 0, quietClean.stderr);
  assert.equal(quietClean.stdout.trim(), '');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-validate-quiet-'));
  const project = path.join(tmp, 'sample-project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  const bkyPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.bky');
  fs.writeFileSync(bkyPath, '<xml><broken>');

  const quietBad = runCli(['validate', project, '--quiet']);
  assert.notEqual(quietBad.status, 0);
  assert.match(quietBad.stderr, /error:/);
  assert.doesNotMatch(quietBad.stdout, /Validation FAILED/);
  assert.doesNotMatch(quietBad.stdout, /screen Screen1/);
});
