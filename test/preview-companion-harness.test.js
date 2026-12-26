'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'verify-preview-companion.js');
const { prepareProjectCopy } = require(SCRIPT);

const enabled = process.env.AI2CLI_PREVIEW_COMPANION_INTEGRATION === '1';
const skipReason = enabled
  ? false
  : 'set AI2CLI_PREVIEW_COMPANION_INTEGRATION=1 to run the offline preview Companion harness';

function runHarness(extraArgs) {
  const result = spawnSync(process.execPath, [SCRIPT, '--hold-ms', '500', ...extraArgs], {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.mode, 'mock');
  assert.ok(report.checks.length > 0);
  assert.ok(report.checks.every((entry) => entry.ok));
  assert.equal(report.bridge.state.screen, 'Screen1');
  assert.equal(report.bridge.state.revision, 5);
  assert.equal(report.mock.maxActiveValues, 1, '/_values polls must not overlap');
  assert.equal(report.mock.valuesRejected, 0);
  assert.equal(report.mock.rejectedSessions, 0);
  assert.ok(report.mock.valuesAborted >= 1, 'in-flight poll is aborted on stop');
  assert.equal(report.mock.macErrors.length, 0);
  assert.equal(report.mock.protocolErrors.length, 0);
  return report;
}

test(
  'preview Companion harness drives the offline mock through the full flow',
  { skip: skipReason, timeout: 120000 },
  () => {
    const report = runHarness([]);
    assert.equal(report.mock.secure, true);
    assert.equal(report.mock.seqErrors.length, 1, 'secure reconnect recovers seq reset');
    assert.deepEqual(report.mock.postSeqs, [1, 2, 3, 1, 2]);
    assert.ok(
      report.checks.some((entry) => entry.name.includes('Invalid Seq recovery')),
      JSON.stringify(report.checks.map((entry) => entry.name))
    );
  }
);

test(
  'preview Companion harness models LAN Legacy sequence preservation',
  { skip: skipReason, timeout: 120000 },
  () => {
    const report = runHarness(['--legacy']);
    assert.equal(report.mock.secure, false);
    assert.equal(report.mock.seqErrors.length, 0, 'legacy /_getversion does not reset seq');
    assert.deepEqual(report.mock.postSeqs, [1, 2, 3, 4, 5]);
    assert.ok(
      report.checks.some((entry) =>
        entry.name.includes('sequence preserved without recovery')
      )
    );
  }
);

test(
  'preview Companion harness rejects project.properties paths that escape the temp copy',
  { skip: skipReason, timeout: 30000 },
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-pb5-escape-'));
    try {
      const project = path.join(dir, 'project');
      fs.cpSync(path.join(ROOT, 'examples', 'sample-project'), project, {
        recursive: true,
      });
      const outside = path.join(dir, 'outside-assets');
      fs.mkdirSync(outside, { recursive: true });
      const propsPath = path.join(project, 'youngandroidproject', 'project.properties');
      const props = fs.readFileSync(propsPath, 'utf8');
      fs.writeFileSync(
        propsPath,
        props.replace(/^assets=.*$/m, 'assets=../../outside-assets')
      );

      assert.throws(
        () => prepareProjectCopy(project),
        /escapes the temporary project copy/
      );
      assert.equal(fs.existsSync(path.join(outside, 'hello.txt')), false);
      assert.equal(fs.existsSync(path.join(outside, 'media', 'note.txt')), false);
      assert.deepEqual(fs.readdirSync(outside), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
);

function makeEscapeFixture(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const project = path.join(dir, 'project');
  fs.cpSync(path.join(ROOT, 'examples', 'sample-project'), project, {
    recursive: true,
  });
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(outside, { recursive: true });
  return { dir, project, outside };
}

test(
  'preview Companion harness rejects a project with symlinked assets/media before writes',
  { skip: skipReason, timeout: 30000 },
  () => {
    const { dir, project, outside } = makeEscapeFixture('ai2cli-pb5-symlink-media-');
    try {
      const assets = path.join(project, 'assets');
      fs.mkdirSync(assets, { recursive: true });
      fs.symlinkSync(outside, path.join(assets, 'media'), 'dir');

      assert.throws(() => prepareProjectCopy(project), /symbolic link/i);
      assert.deepEqual(fs.readdirSync(outside), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
);

test(
  'preview Companion harness rejects a project with symlinked assets/hello.txt before writes',
  { skip: skipReason, timeout: 30000 },
  () => {
    const { dir, project, outside } = makeEscapeFixture('ai2cli-pb5-symlink-hello-');
    try {
      const assets = path.join(project, 'assets');
      fs.mkdirSync(assets, { recursive: true });
      const target = path.join(outside, 'hello-target.txt');
      fs.writeFileSync(target, 'do-not-touch');
      fs.symlinkSync(target, path.join(assets, 'hello.txt'), 'file');

      assert.throws(() => prepareProjectCopy(project), /symbolic link/i);
      assert.equal(fs.readFileSync(target, 'utf8'), 'do-not-touch');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
);

test(
  'preview Companion harness rejects a dangling Screen2.scm symlink before writes',
  { skip: skipReason, timeout: 30000 },
  () => {
    const { dir, project, outside } = makeEscapeFixture('ai2cli-pb5-symlink-screen2-');
    try {
      const screenDir = path.join(project, 'src', 'com', 'example', 'clock');
      const target = path.join(outside, 'dangling-screen2.scm');
      fs.symlinkSync(target, path.join(screenDir, 'Screen2.scm'), 'file');

      assert.throws(() => prepareProjectCopy(project), /symbolic link/i);
      assert.equal(fs.existsSync(target), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
);
