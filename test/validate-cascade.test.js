'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateProject } = require('../src/validate');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const MODULAR = path.join(ROOT, 'examples', 'modular-counter');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');
const MODULAR_SCREEN_DIR = path.join('src', 'com', 'example', 'counter');
const SAMPLE_SCREEN_DIR = path.join('src', 'com', 'example', 'clock');

function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function copyExample(t, source, name) {
  const dir = path.join(tempDir(t, 'ai2cli-cascade-'), name);
  fs.cpSync(source, dir, { recursive: true });
  return dir;
}

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    cwd: ROOT,
  });
}

test('validate suppresses derived .scm and .bky cascades after a .ai2 parse failure', async (t) => {
  const project = copyExample(t, MODULAR, 'project');
  const logicPath = path.join(project, MODULAR_SCREEN_DIR, 'Screen1.logic.ai2');
  fs.appendFileSync(logicPath, '\nvar broken = (\n');

  const result = await validateProject({ target: project });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((entry) =>
      /Screen1\.logic\.ai2:\d+:\d+: Unexpected token "EOF" in expression/.test(entry)
    ),
    `expected real parse error in: ${result.errors.join('\n')}`
  );
  assert.ok(
    !result.errors.some((entry) => /has no matching \.scm/.test(entry)),
    `missing .scm cascade leaked into errors: ${result.errors.join('\n')}`
  );
  assert.ok(
    !result.warnings.some((entry) => /orphan \.bky/.test(entry)),
    `orphan .bky cascade leaked into warnings: ${result.warnings.join('\n')}`
  );

  const cli = runCli(['validate', project, '--json']);
  assert.equal(cli.status, 1, cli.stderr + cli.stdout);
  const data = JSON.parse(cli.stdout);
  assert.equal(data.ok, false);
  assert.ok(data.errors.some((entry) => /Unexpected token "EOF" in expression/.test(entry)));
  assert.ok(!data.errors.some((entry) => /has no matching \.scm/.test(entry)));
});

test('validate suppresses orphan .bky and main .scm cascades when generated .scm is absent', async (t) => {
  const project = copyExample(t, MODULAR, 'project-no-scm');
  const screenDir = path.join(project, MODULAR_SCREEN_DIR);
  fs.rmSync(path.join(screenDir, 'Screen1.scm'));
  fs.appendFileSync(path.join(screenDir, 'Screen1.logic.ai2'), '\nvar broken = (\n');

  const result = await validateProject({ target: project });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((entry) => /Screen1\.logic\.ai2.*Unexpected token/.test(entry)),
    `expected real parse error in: ${result.errors.join('\n')}`
  );
  assert.ok(
    !result.errors.some((entry) => /has no matching \.scm/.test(entry)),
    `missing .scm cascade leaked into errors: ${result.errors.join('\n')}`
  );
  assert.ok(
    !result.warnings.some((entry) => /orphan \.bky/.test(entry)),
    `orphan .bky cascade leaked into warnings: ${result.warnings.join('\n')}`
  );
});

test('validate still reports a genuine missing main screen .scm without .ai2 source', async (t) => {
  const project = copyExample(t, SAMPLE, 'sample-no-screen');
  const screenDir = path.join(project, SAMPLE_SCREEN_DIR);
  fs.rmSync(path.join(screenDir, 'Screen1.scm'));
  fs.rmSync(path.join(screenDir, 'Screen1.bky'));

  const result = await validateProject({ target: project });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((entry) =>
      /youngandroidproject\/project\.properties: main screen "Screen1" has no matching \.scm under source/.test(
        entry
      )
    ),
    `expected genuine missing main .scm error in: ${result.errors.join('\n')}`
  );

  const cli = runCli(['validate', project, '--json']);
  assert.equal(cli.status, 1, cli.stderr + cli.stdout);
  const data = JSON.parse(cli.stdout);
  assert.equal(data.ok, false);
  assert.ok(data.errors.some((entry) => /has no matching \.scm under source/.test(entry)));
});
