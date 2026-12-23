'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { lintTarget } = require('../src/lint');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');

const SCM_REL = path.join('src', 'com', 'example', 'clock', 'Screen1.scm');
const BKY_REL = path.join('src', 'com', 'example', 'clock', 'Screen1.bky');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    cwd: options.cwd || ROOT,
  });
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function tempProject(prefix = 'ai2cli-lint-') {
  const tmp = tempDir(prefix);
  const project = path.join(tmp, 'project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  return project;
}

function bkyPath(project) {
  return path.join(project, BKY_REL);
}

function scmPath(project) {
  return path.join(project, SCM_REL);
}

function writeBky(project, xml) {
  fs.writeFileSync(bkyPath(project), xml, 'utf8');
}

function writeScm(project, formObject) {
  fs.writeFileSync(
    scmPath(project),
    '#|\n$JSON\n' + JSON.stringify(formObject) + '\n|#',
    'utf8'
  );
}

function wrapXml(inner) {
  return `<xml xmlns="https://developers.google.com/blockly/xml">${inner}</xml>`;
}

function eventBlock({
  id = 'event1',
  instance = 'Button1',
  event = 'Click',
  x = '40',
  y = '40',
  body = '',
} = {}) {
  const coords = x === null || y === null ? '' : ` x="${x}" y="${y}"`;
  return (
    `<block type="component_event" id="${id}"${coords}>` +
    `<mutation component_type="Button" is_generic="false" instance_name="${instance}" event_name="${event}"></mutation>` +
    `<field name="COMPONENT_SELECTOR">${instance}</field>` +
    `<statement name="DO">${body}</statement>` +
    `</block>`
  );
}

function compareBlock({ id = 'cmp1', op = 'EQ', a = '', b = '' } = {}) {
  return (
    `<block type="logic_compare" id="${id}">` +
    `<field name="OP">${op}</field>` +
    `<value name="A">${a}</value>` +
    `<value name="B">${b}</value>` +
    `</block>`
  );
}

const TEXT_LITERAL =
  '<block type="text" id="text1"><field name="TEXT">0</field></block>';

const TEXT_GETTER =
  '<block type="component_set_get" id="getText1">' +
  '<mutation component_type="Label" is_generic="false" instance_name="Label1" set_or_get="get" property_name="Text"></mutation>' +
  '<field name="COMPONENT_SELECTOR">Label1</field>' +
  '<field name="PROP">Text</field>' +
  '</block>';

const NUMBER_LITERAL =
  '<block type="math_number" id="number1"><field name="NUM">0</field></block>';

function lintJson(target, extra = []) {
  const result = runCli(['lint', target, '--json', ...extra]);
  let json = null;
  try {
    json = JSON.parse(result.stdout);
  } catch (_) {
    // Let the assertion below report stdout/stderr.
  }
  return { result, json };
}

function rulesOf(json) {
  return (json ? json.warnings : []).map((warning) => warning.rule);
}

test('lint text-coercion warns for text literals and .Text getters in logic_compare', () => {
  const project = tempProject('ai2cli-lint-coercion-');
  writeBky(
    project,
    wrapXml(
      eventBlock({
        body:
          compareBlock({ id: 'cmpLiteral', op: 'EQ', a: TEXT_LITERAL, b: NUMBER_LITERAL }) +
          compareBlock({ id: 'cmpGetter', op: 'NEQ', a: NUMBER_LITERAL, b: TEXT_GETTER }),
      })
    )
  );

  const { result, json } = lintJson(project);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(json, `expected JSON stdout, got: ${result.stdout}`);
  const warnings = json.warnings.filter((warning) => warning.rule === 'text-coercion');
  assert.equal(warnings.length, 2, JSON.stringify(json.warnings));
  assert.match(warnings[0].message, /text_compare/);

  // Numeric-only comparisons stay clean.
  writeBky(
    project,
    wrapXml(
      eventBlock({
        body: compareBlock({
          id: 'cmpNumber',
          op: 'EQ',
          a: NUMBER_LITERAL,
          b: '<block type="math_number" id="number2"><field name="NUM">1</field></block>',
        }),
      })
    )
  );
  const clean = lintJson(project);
  assert.deepEqual(rulesOf(clean.json), []);
});

test('lint orphan-block warns for disconnected top-level blocks but allows events and declarations', () => {
  const project = tempProject('ai2cli-lint-orphan-');
  writeBky(
    project,
    wrapXml(
      `<block type="math_number" id="orphan1" x="40" y="40"><field name="NUM">7</field></block>`
    )
  );

  const { result, json } = lintJson(project);
  assert.equal(result.status, 0, result.stderr);
  const warnings = json.warnings.filter((warning) => warning.rule === 'orphan-block');
  assert.equal(warnings.length, 1, JSON.stringify(json.warnings));
  assert.match(warnings[0].message, /math_number/);

  // The sample uses a legacy event block type and must not be flagged.
  const sample = lintTarget(SAMPLE);
  assert.equal(
    sample.warnings.filter((warning) => warning.rule === 'orphan-block').length,
    0
  );
});

test('lint unused-symbol warns only for unreferenced globals and procedures', () => {
  const project = tempProject('ai2cli-lint-unused-');
  const body =
    '<block type="lexical_variable_get" id="getUsed"><field name="VAR">global used</field></block>' +
    '<next><block type="procedures_callnoreturn" id="callUsed">' +
    '<mutation name="usedProc"></mutation>' +
    '<field name="PROCNAME">usedProc</field>' +
    '</block></next>';
  writeBky(
    project,
    wrapXml(
      `<block type="global_declaration" id="globalCounter" x="40" y="40">` +
        `<field name="NAME">counter</field>` +
        `<value name="VALUE"><block type="math_number" id="zero"><field name="NUM">0</field></block></value>` +
        `</block>` +
        `<block type="global_declaration" id="globalUsed" x="420" y="40">` +
        `<field name="NAME">used</field>` +
        `<value name="VALUE"><block type="math_number" id="zero2"><field name="NUM">0</field></block></value>` +
        `</block>` +
        `<block type="procedures_defnoreturn" id="procUnused" x="40" y="340">` +
        `<mutation />` +
        `<field name="NAME">unusedProc</field>` +
        `<statement name="STACK"></statement>` +
        `</block>` +
        `<block type="procedures_defnoreturn" id="procUsed" x="420" y="340">` +
        `<mutation />` +
        `<field name="NAME">usedProc</field>` +
        `<statement name="STACK"></statement>` +
        `</block>` +
        eventBlock({ id: 'event1', x: '40', y: '640', body })
    )
  );

  const { result, json } = lintJson(project);
  assert.equal(result.status, 0, result.stderr);
  const warnings = json.warnings.filter((warning) => warning.rule === 'unused-symbol');
  const messages = warnings.map((warning) => warning.message).join('\n');
  assert.match(messages, /counter/);
  assert.match(messages, /unusedProc/);
  assert.doesNotMatch(messages, /\bused\b/);
  assert.doesNotMatch(messages, /"usedProc"/);
  assert.equal(warnings.length, 2, JSON.stringify(json.warnings));
});

test('lint stacked-blocks warns for missing or identical top-level coordinates', () => {
  const project = tempProject('ai2cli-lint-stacked-');

  // Missing coordinates on multiple top-level blocks.
  writeBky(
    project,
    wrapXml(
      eventBlock({ id: 'event1', x: null, y: null }) +
        eventBlock({ id: 'event2', instance: 'Button1', event: 'LongClick', x: null, y: null })
    )
  );
  let parsed = lintJson(project);
  assert.equal(parsed.result.status, 0, parsed.result.stderr);
  assert.equal(
    parsed.json.warnings.filter((warning) => warning.rule === 'stacked-blocks').length,
    1,
    JSON.stringify(parsed.json.warnings)
  );

  // Identical coordinates on multiple top-level blocks.
  writeBky(
    project,
    wrapXml(
      eventBlock({ id: 'event1', x: '40', y: '40' }) +
        eventBlock({ id: 'event2', instance: 'Button1', event: 'LongClick', x: '40', y: '40' })
    )
  );
  parsed = lintJson(project);
  assert.equal(parsed.result.status, 0, parsed.result.stderr);
  const duplicateWarnings = parsed.json.warnings.filter(
    (warning) => warning.rule === 'stacked-blocks'
  );
  assert.equal(duplicateWarnings.length, 1, JSON.stringify(parsed.json.warnings));
  assert.match(duplicateWarnings[0].message, /40/);

  // Distinct coordinates are clean.
  writeBky(
    project,
    wrapXml(
      eventBlock({ id: 'event1', x: '40', y: '40' }) +
        eventBlock({ id: 'event2', instance: 'Button1', event: 'LongClick', x: '420', y: '40' })
    )
  );
  assert.deepEqual(rulesOf(lintJson(project).json), []);
});

test('lint crowded-layout warns for 3+ consecutive touch targets without spacers', () => {
  const project = tempProject('ai2cli-lint-crowded-');
  const button = (index) => ({
    $Name: `Button${index}`,
    $Type: 'Button',
    $Version: '5',
    Uuid: String(1000 + index),
    Text: `B${index}`,
  });
  const label = (index) => ({
    $Name: `Label${index}`,
    $Type: 'Label',
    $Version: '2',
    Uuid: String(2000 + index),
    Text: '',
  });
  const arrangement = {
    $Name: 'VerticalArrangement1',
    $Type: 'VerticalArrangement',
    $Version: '2',
    Uuid: '-500',
    $Components: [button(1), button(2), button(3), button(4)],
  };
  const formObject = {
    YaVersion: '76',
    Source: 'Form',
    Properties: {
      $Name: 'Screen1',
      $Type: 'Form',
      $Version: '10',
      Uuid: '0',
      Title: 'Crowded',
      $Components: [
        arrangement,
        {
          $Name: 'HorizontalArrangement1',
          $Type: 'HorizontalArrangement',
          $Version: '2',
          Uuid: '-501',
          $Components: [button(5)],
        },
        {
          $Name: 'HorizontalArrangement2',
          $Type: 'HorizontalArrangement',
          $Version: '2',
          Uuid: '-502',
          $Components: [button(6)],
        },
        {
          $Name: 'HorizontalArrangement3',
          $Type: 'HorizontalArrangement',
          $Version: '2',
          Uuid: '-503',
          $Components: [button(7)],
        },
      ],
    },
  };
  writeScm(project, formObject);

  const { result, json } = lintJson(project);
  assert.equal(result.status, 0, result.stderr);
  const warnings = json.warnings.filter((warning) => warning.rule === 'crowded-layout');
  assert.equal(warnings.length, 2, JSON.stringify(json.warnings));
  assert.match(warnings.map((warning) => warning.message).join('\n'), /VerticalArrangement1/);
  assert.match(warnings.map((warning) => warning.message).join('\n'), /Form|Screen1/);

  // A spacer breaks the consecutive run.
  arrangement.$Components = [
    button(1),
    button(2),
    label(1),
    button(3),
    button(4),
  ];
  formObject.Properties.$Components = [arrangement];
  writeScm(project, formObject);
  const clean = lintJson(scmPath(project));
  assert.equal(clean.result.status, 0, clean.result.stderr);
  assert.deepEqual(
    clean.json.warnings.filter((warning) => warning.rule === 'crowded-layout'),
    []
  );
});

test('lint --strict and validate --strict fail on warnings while default stays non-blocking', () => {
  const project = tempProject('ai2cli-lint-strict-');
  const existing = fs.readFileSync(bkyPath(project), 'utf8');
  const unusedGlobal =
    '<block type="global_declaration" id="unusedGlobal" x="500" y="500">' +
    '<field name="NAME">unusedFlag</field>' +
    '<value name="VALUE"><block type="logic_boolean" id="bool1"><field name="BOOL">TRUE</field></block></value>' +
    '</block>';
  fs.writeFileSync(
    bkyPath(project),
    existing.replace('</xml>', unusedGlobal + '</xml>'),
    'utf8'
  );

  const lintDefault = runCli(['lint', project]);
  assert.equal(lintDefault.status, 0, lintDefault.stderr);
  assert.match(lintDefault.stdout, /Lint/);
  assert.match(lintDefault.stdout, /\[unused-symbol\]/);

  const lintStrict = runCli(['lint', project, '--strict']);
  assert.equal(lintStrict.status, 1, lintStrict.stderr);
  assert.match(lintStrict.stdout, /\[unused-symbol\]/);

  const validateDefault = runCli(['validate', project]);
  assert.equal(validateDefault.status, 0, validateDefault.stderr);
  assert.match(validateDefault.stdout, /Validation OK/);
  assert.match(validateDefault.stdout, /warning: .*\[unused-symbol\]/);

  const validateStrict = runCli(['validate', project, '--strict']);
  assert.equal(validateStrict.status, 1, validateStrict.stderr);
  assert.match(validateStrict.stdout, /\[unused-symbol\]/);

  // Clean sample project passes both default and strict validation/lint.
  const cleanLint = runCli(['lint', SAMPLE, '--strict']);
  assert.equal(cleanLint.status, 0, cleanLint.stderr);
  assert.match(cleanLint.stdout, /Lint OK/);
  const cleanValidate = runCli(['validate', SAMPLE, '--strict']);
  assert.equal(cleanValidate.status, 0, cleanValidate.stderr);
  assert.match(cleanValidate.stdout, /Validation OK/);
});

test('lint exits 1 on a schema-level .bky/XML error even without --strict', () => {
  const project = tempProject('ai2cli-lint-badxml-');
  writeBky(project, '<xml><block type="component_event"></xml>');
  const result = runCli(['lint', project]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr + result.stdout, /Invalid|error/i);
});

test('lint analysis on the sample project stays under 20 ms', () => {
  // Warm module/fs state, then measure the static-analysis call itself.
  lintTarget(SAMPLE);
  const start = process.hrtime.bigint();
  const result = lintTarget(SAMPLE);
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
  assert.equal(result.warnings.length, 0, JSON.stringify(result.warnings));
  assert.ok(elapsedMs < 20, `lint took ${elapsedMs.toFixed(2)}ms`);
});

test('lint --quiet suppresses success headers and keeps diagnostics', () => {
  const clean = runCli(['lint', SAMPLE, '--quiet']);
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(clean.stdout.trim(), '');

  const project = tempProject('ai2cli-lint-quiet-');
  writeBky(
    project,
    wrapXml(
      `<block type="math_number" id="orphan1" x="40" y="40"><field name="NUM">7</field></block>`
    )
  );
  const warned = runCli(['lint', project, '--quiet']);
  assert.equal(warned.status, 0, warned.stderr);
  assert.match(warned.stdout, /warning: .*\[orphan-block\]/);
  assert.doesNotMatch(warned.stdout, /Lint warnings/);

  const strict = runCli(['lint', project, '--quiet', '--strict']);
  assert.equal(strict.status, 1, strict.stderr);
  assert.match(strict.stdout, /\[orphan-block\]/);
  assert.doesNotMatch(strict.stdout, /Lint FAILED/);

  writeBky(project, '<xml><broken>');
  const bad = runCli(['lint', project, '--quiet']);
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /error:/);
  assert.doesNotMatch(bad.stderr + bad.stdout, /Lint FAILED/);
});
