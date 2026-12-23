'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const COMPONENTS = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'vendor', 'appinventor', 'simple_components.json'), 'utf8')
);
const BY_NAME = new Map(COMPONENTS.map((component) => [component.name, component]));

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('describe with no arguments lists every vendored component and exact version', () => {
  const result = runCli(['describe']);
  assert.equal(result.status, 0, result.stderr);

  const parsed = [];
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.match(/^(\S+)\s+\$Version\s+(\S+)$/);
    if (match) {
      parsed.push({ name: match[1], version: match[2] });
    }
  }

  const expected = COMPONENTS.map((component) => ({
    name: component.name,
    version: String(component.version),
  })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  assert.deepEqual(parsed, expected);
});

test('describe Button prints .scm properties, events, methods, and mutation snippets', () => {
  const button = BY_NAME.get('Button');
  assert.ok(button);

  const result = runCli(['describe', 'Button']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Button\s+\$Version 8$/m);
  assert.match(result.stdout, new RegExp(`runtime type: ${escapeRegExp(button.type)}`));
  assert.match(result.stdout, new RegExp(`category: ${escapeRegExp(button.categoryString)}`));

  for (const property of button.properties) {
    const line = new RegExp(
      `^\\s+${escapeRegExp(property.name)}\\s+type=${escapeRegExp(property.editorType)}\\s+default=${escapeRegExp(
        JSON.stringify(property.defaultValue)
      )}$`,
      'm'
    );
    assert.match(result.stdout, line, `missing property line for ${property.name}`);
  }

  for (const event of button.events) {
    assert.match(
      result.stdout,
      new RegExp(`^\\s+${escapeRegExp(event.name)}\\(`, 'm'),
      `missing event ${event.name}`
    );
  }
  assert.match(result.stdout, /^\s+methods:\s*$/m);
  assert.match(result.stdout, /\(none\)/);

  assert.match(result.stdout, /component_event/);
  assert.match(result.stdout, /component_type="Button"/);
  assert.match(result.stdout, /event_name="Click"/);
  assert.match(result.stdout, /component_set_get/);
  assert.match(result.stdout, /set_or_get="set"/);
  assert.match(result.stdout, /property_name="Text"/);
  assert.match(result.stdout, /component_component_block/);
});

test('describe Clock and TextBox expose event, method, and parameter metadata', () => {
  const clock = BY_NAME.get('Clock');
  const clockResult = runCli(['describe', 'Clock']);
  assert.equal(clockResult.status, 0, clockResult.stderr);
  assert.match(clockResult.stdout, /^Clock\s+\$Version 4$/m);
  assert.match(clockResult.stdout, /^\s+Timer\(/m);
  for (const methodName of ['FormatTime', 'Now', 'AddDays', 'SystemTime']) {
    assert.ok(clock && clock.methods.some((method) => method.name === methodName));
    assert.match(clockResult.stdout, new RegExp(`^\\s+${methodName}\\(`, 'm'));
  }
  assert.match(clockResult.stdout, /component_method/);
  assert.match(clockResult.stdout, /method_name="FormatTime"/);
  assert.match(clockResult.stdout, /<value name="ARG0">/);

  const textBoxResult = runCli(['describe', 'TextBox']);
  assert.equal(textBoxResult.status, 0, textBoxResult.stderr);
  assert.match(textBoxResult.stdout, /^TextBox\s+\$Version 15$/m);
  assert.match(textBoxResult.stdout, /^\s+TextChanged\(/m);
  assert.match(textBoxResult.stdout, /^\s+MoveCursorTo\(position: number\)/m);
});

test('describe Form prints the current Form version and Runtime properties', () => {
  const form = BY_NAME.get('Form');
  assert.ok(form);
  const result = runCli(['describe', 'Form']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Form\s+\$Version 32$/m);
  assert.match(result.stdout, /^\s+Title\s+type=string\s+default=""/m);
  assert.match(result.stdout, /^\s+Initialize\(/m);
  assert.match(result.stdout, /^\s+AskForPermission\(/m);
});

test('describe rejects unknown components with a clear error', () => {
  const result = runCli(['describe', 'NoSuchComponent']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown component: NoSuchComponent/);
  assert.match(result.stderr, /ai2cli describe/);
});

test('describe example mutation snippets are well-formed XML', () => {
  const result = runCli(['describe', 'Button']);
  assert.equal(result.status, 0, result.stderr);
  const snippets = result.stdout.match(/<block\b[\s\S]*?<\/block>/g) || [];
  assert.ok(snippets.length >= 4, `expected at least 4 block snippets, found ${snippets.length}`);

  const { DOMParser } = new JSDOM('').window;
  for (const snippet of snippets) {
    const doc = new DOMParser().parseFromString(
      `<xml xmlns="https://developers.google.com/blockly/xml">${snippet}</xml>`,
      'text/xml'
    );
    assert.equal(doc.getElementsByTagName('parsererror').length, 0, snippet);
  }
});

test('describe --dsl prints .ai2 usage and omits .bky XML snippets', () => {
  const button = runCli(['describe', 'Button', '--dsl']);
  assert.equal(button.status, 0, button.stderr);
  assert.match(button.stdout, /\.ai2 properties:/);
  assert.match(button.stdout, /\.ai2 events:/);
  assert.match(button.stdout, /when Button1\.Click\(\)/);
  assert.doesNotMatch(button.stdout, /<block/);
  assert.doesNotMatch(button.stdout, /\.bky mutation snippets/);

  const clock = runCli(['describe', 'Clock', '--dsl']);
  assert.equal(clock.status, 0, clock.stderr);
  assert.match(clock.stdout, /\.ai2 methods:/);
  assert.match(clock.stdout, /call Clock1\.FormatTime\(/);
  assert.doesNotMatch(clock.stdout, /<block/);
});

test('describe --no-snippets keeps metadata and suppresses XML templates', () => {
  const result = runCli(['describe', 'Button', '--no-snippets']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Button\s+\$Version 8$/m);
  assert.match(result.stdout, /\.scm properties:/);
  assert.match(result.stdout, /events:/);
  assert.match(result.stdout, /methods:/);
  assert.doesNotMatch(result.stdout, /<block/);
  assert.doesNotMatch(result.stdout, /\.bky mutation snippets/);
});
