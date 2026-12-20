'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateYail, createYailSession } = require('../src/generate');
const { preflightBkyXml } = require('../src/harness');
const { validateProject } = require('../src/validate');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures', 'upstream');

function fixture(name) {
  return {
    scmPath: path.join(FIXTURES, name, 'Screen1.scm'),
    bkyPath: path.join(FIXTURES, name, 'Screen1.bky'),
  };
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('generateYail defaults to the linkedom runtime', async () => {
  const { scmPath, bkyPath } = fixture('clock');
  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
  });
  assert.equal(result.runtime, 'linkedom');
  assert.equal(result.fallbackReason, undefined);
  assert.match(result.code, /\(init-runtime\)/);
  assert.match(result.code, /\(define-event Button1 Click\(\)/);
});

test('preflightBkyXml rejects missing mutator tags quickly before Blockly boots', () => {
  const cases = [
    [
      'text_contains',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="text_contains" id="c1"><field name="OP">CONTAINS</field></block></xml>',
      /missing required <mutation>/,
    ],
    [
      'text_split',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="text_split" id="s1"><field name="OP">SPLIT</field></block></xml>',
      /missing required <mutation>/,
    ],
    [
      'text_join',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="text_join" id="j1"></block></xml>',
      /missing required <mutation>/,
    ],
    [
      'procedures_defnoreturn',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="procedures_defnoreturn" id="p1"><field name="NAME">foo</field></block></xml>',
      /missing required <mutation>/,
    ],
    [
      'math_add without items',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="math_add" id="m1"><mutation></mutation></block></xml>',
      /missing required "items"/,
    ],
    [
      'text_contains without mode',
      '<xml xmlns="https://developers.google.com/blockly/xml"><block type="text_contains" id="c2"><mutation></mutation></block></xml>',
      /missing required "mode"/,
    ],
  ];
  for (const [label, xml, expected] of cases) {
    const start = process.hrtime.bigint();
    assert.throws(() => preflightBkyXml(xml), (err) => {
      assert.match(err.message, /Invalid \.bky XML/);
      assert.match(err.message, expected);
      return true;
    }, label);
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(elapsedMs < 10, `${label} preflight took ${elapsedMs.toFixed(2)}ms`);
  }
});

test('preflightBkyXml rejects malformed XML and accepts valid fixtures', () => {
  assert.throws(() => preflightBkyXml('<xml><block></xml>'), /Invalid \.bky XML/);
  assert.throws(() => preflightBkyXml('<xml><block type="text">'), /Invalid \.bky XML/);
  for (const name of fs.readdirSync(FIXTURES)) {
    const bkyPath = path.join(FIXTURES, name, 'Screen1.bky');
    if (!fs.existsSync(bkyPath)) {
      continue;
    }
    assert.doesNotThrow(
      () => preflightBkyXml(fs.readFileSync(bkyPath, 'utf8')),
      `${name} should pass preflight`
    );
  }
  assert.doesNotThrow(() =>
    preflightBkyXml(
      fs.readFileSync(
        path.join(
          ROOT,
          'examples',
          'scientific-calculator',
          'src',
          'com',
          'example',
          'calculator',
          'Screen1.bky'
        ),
        'utf8'
      )
    )
  );
});

test('createYailSession keeps one warm runtime across reloads', async () => {
  const tmp = tempDir('ai2cli-warm-session-');
  const project = path.join(tmp, 'sample-project');
  fs.cpSync(path.join(ROOT, 'examples', 'sample-project'), project, { recursive: true });
  const scmPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.scm');
  const bkyPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.bky');

  const session = createYailSession({ runtime: 'linkedom' });
  try {
    const first = await session.generate({
      scmPath,
      bkyPath,
      packageName: 'com.example.clock.Screen1',
    });
    const warmRuntime = session.runtime;
    assert.equal(first.runtime, 'linkedom');
    assert.ok(warmRuntime, 'session should own an initialized runtime');

    const scm = fs.readFileSync(scmPath, 'utf8');
    assert.ok(scm.includes('ClockTest'));
    fs.writeFileSync(scmPath, scm.replace('ClockTest', 'ReloadedTitle'));

    const second = await session.generate({
      scmPath,
      bkyPath,
      packageName: 'com.example.clock.Screen1',
    });
    assert.equal(session.runtime, warmRuntime, 'the same runtime instance should be reused');
    assert.match(second.code, /ReloadedTitle/);
    assert.equal(second.blockCount, first.blockCount);
  } finally {
    session.close();
  }
});

test('validateProject handles a 1000+ block screen in under one second', async () => {
  const tmp = tempDir('ai2cli-perf-');
  fs.mkdirSync(path.join(tmp, 'youngandroidproject'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'src', 'com', 'example', 'bench'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, 'youngandroidproject', 'project.properties'),
    'main=com.example.bench.Screen1\nname=Bench\nsource=../src\nassets=../assets\n'
  );
  fs.copyFileSync(
    path.join(FIXTURES, 'backgroundColor', 'Screen1.scm'),
    path.join(tmp, 'src', 'com', 'example', 'bench', 'Screen1.scm')
  );
  const blocks = [];
  for (let i = 0; i < 1200; i++) {
    blocks.push(
      `<block type="text" id="t${i}" x="${(i % 10) * 200}" y="${Math.floor(i / 10) * 40}">` +
        `<field name="TEXT">x${i}</field></block>`
    );
  }
  fs.writeFileSync(
    path.join(tmp, 'src', 'com', 'example', 'bench', 'Screen1.bky'),
    '<xml xmlns="https://developers.google.com/blockly/xml">' + blocks.join('') + '</xml>'
  );

  const started = process.hrtime.bigint();
  const result = await validateProject({ target: tmp });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.ok(result.screens[0].blockCount >= 1200);
  assert.ok(elapsedMs < 1000, `validateProject took ${elapsedMs.toFixed(0)}ms`);
});
