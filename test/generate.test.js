'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateYail } = require('../src/generate');

const FIXTURES = path.join(__dirname, 'fixtures', 'upstream');

function fixture(name) {
  return {
    scmPath: path.join(FIXTURES, name, 'Screen1.scm'),
    bkyPath: path.join(FIXTURES, name, 'Screen1.bky'),
  };
}

function tempOut(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-test-'));
  return path.join(dir, name);
}

test('generateYail emits and writes app YAIL for a form-only fixture', async () => {
  const { scmPath, bkyPath } = fixture('backgroundColor');
  const outPath = tempOut('Screen1.yail');
  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
    outPath,
    runtime: 'jsdom',
  });
  assert.equal(result.runtime, 'jsdom');
  assert.match(result.code, /\(define-form fakepackagename Screen1 #f\)/);
  assert.match(result.code, /\(require <com\.google\.youngandroid\.runtime>\)/);
  assert.match(result.code, /\(init-runtime\)/);
  assert.equal(fs.readFileSync(outPath, 'utf8'), result.code);
  assert.equal(result.hasEvents, false);
});

test('generateYail hydrates components and emits event YAIL', async () => {
  const { scmPath, bkyPath } = fixture('clock');
  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
    runtime: 'jsdom',
  });
  assert.equal(result.hasEvents, true);
  assert.match(result.code, /\(add-component Screen1 com\.google\.appinventor\.components\.runtime\.Clock Clock1/);
  assert.match(result.code, /\(define-event Button1 Click\(\)/);
  assert.match(result.code, /call-component-method 'Clock1 'FormatTime/);
  assert.ok(result.components.some((component) => component.name === 'Clock1'));
});

test('generateYail handles component-rich projects with local definitions and procedures', async () => {
  const { scmPath, bkyPath } = fixture('makeQuiz');
  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
    runtime: 'jsdom',
  });
  assert.ok(result.blockCount > 5);
  assert.equal(result.hasEvents, true);
  assert.match(result.code, /\(define-event /);
  assert.match(result.code, /\(def /);
});

test('every vendored upstream fixture generates non-empty YAIL', async () => {
  const entries = fs.readdirSync(FIXTURES, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = path.join(FIXTURES, entry.name);
    const scmPath = path.join(dir, 'Screen1.scm');
    const bkyPath = path.join(dir, 'Screen1.bky');
    if (!fs.existsSync(scmPath) || !fs.existsSync(bkyPath)) {
      continue;
    }
    const result = await generateYail({
      scmPath,
      bkyPath,
      packageName: 'fakepackagename',
      runtime: 'jsdom',
    });
    assert.ok(result.code.trim().length > 0, `${entry.name} produced empty YAIL`);
    assert.match(result.code, /\(define-form fakepackagename Screen1/, entry.name);
    assert.match(result.code, /\(init-runtime\)/, entry.name);
    count++;
  }
  assert.ok(count >= 10, `expected at least 10 fixtures, got ${count}`);
});

test('generateYail rejects unresolved component instances in .bky', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-bad-'));
  const scmPath = path.join(dir, 'Screen1.scm');
  const bkyPath = path.join(dir, 'Screen1.bky');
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
  fs.writeFileSync(
    bkyPath,
    '<xml xmlns="https://developers.google.com/blockly/xml">' +
      '<block type="component_event">' +
      '<mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation>' +
      '<field name="COMPONENT_SELECTOR">Button1</field>' +
      '</block></xml>'
  );
  await assert.rejects(
    generateYail({ scmPath, bkyPath, packageName: 'fakepackagename', runtime: 'jsdom' }),
    /Unresolved component or mutation bindings.*unknown component instance/
  );
});

test('generateYail rejects malformed .bky XML', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-badxml-'));
  const scmPath = path.join(dir, 'Screen1.scm');
  const bkyPath = path.join(dir, 'Screen1.bky');
  fs.copyFileSync(fixture('backgroundColor').scmPath, scmPath);
  fs.writeFileSync(bkyPath, '<xml><block></xml>');
  await assert.rejects(
    generateYail({ scmPath, bkyPath, packageName: 'fakepackagename', runtime: 'jsdom' }),
    /Invalid \.bky XML/
  );
});

test('generateYail emits wrapped REPL YAIL without the app prelude', async () => {
  const { scmPath, bkyPath } = fixture('clock');
  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
    forRepl: true,
    runtime: 'jsdom',
  });
  assert.ok(result.code.trimStart().startsWith('(begin'));
  assert.match(result.code, /\(clear-current-form\)/);
  assert.match(result.code, /\(init-runtime\)/);
  assert.match(result.code, /\(call-Initialize-of-components 'Screen1/);
  assert.match(result.code, /\(define-event Button1 Click\(\)/);
  assert.doesNotMatch(result.code, /\(define-form /);
  assert.doesNotMatch(result.code, /\(require <com\.google\.youngandroid\.runtime>\)/);
});
