'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseScm } = require('../src/scm');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const GUIDE = path.join(ROOT, 'docs', 'AUTHORING_GUIDE.md');
const COMPONENTS = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'vendor', 'appinventor', 'simple_components.json'), 'utf8')
);
const BY_NAME = new Map(COMPONENTS.map((component) => [component.name, component]));

const EXPECTED_EXAMPLES = new Map([
  ['button-label-update', 'Button clicked'],
  ['textbox-input', 'You typed:'],
  ['clock-timer', 'FormatTime'],
  ['if-else-global', 'Exactly three'],
]);

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function extractExamples(markdown) {
  const examples = [];
  const marker = /<!-- ai2cli-example: ([a-z0-9-]+) -->\s*```scm\n([\s\S]*?)\n```\s*```bky\n([\s\S]*?)\n```\s*<!-- \/ai2cli-example -->/g;
  let match;
  while ((match = marker.exec(markdown)) !== null) {
    examples.push({
      id: match[1],
      scm: match[2],
      bky: match[3],
    });
  }
  return examples;
}

function tempProject(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ai2cli-guide-${id}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const screenDir = path.join(dir, 'src', 'com', 'example', 'guide');
  fs.mkdirSync(screenDir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'youngandroidproject'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'youngandroidproject', 'project.properties'),
    [
      'main=com.example.guide.Screen1',
      `name=guide-${id}`,
      'source=../src',
      'assets=../assets',
      'build=../build',
      '',
    ].join('\n')
  );
  return { dir, screenDir };
}

test('authoring guide documents required file formats and block schemas', () => {
  assert.ok(fs.existsSync(GUIDE), 'docs/AUTHORING_GUIDE.md must exist');
  const text = fs.readFileSync(GUIDE, 'utf8');
  const required = [
    '#|',
    '$JSON',
    'YaVersion',
    'Uuid',
    '$Components',
    '<xml xmlns="https://developers.google.com/blockly/xml">',
    'component_event',
    'component_method',
    'component_set_get',
    'component_component_block',
    'global_declaration',
    'lexical_variable_get',
    'lexical_variable_set',
    'math_number',
    'text_join',
    'logic_compare',
    'controls_if',
    'BackgroundColor',
  ];
  for (const needle of required) {
    assert.ok(text.includes(needle), `guide is missing required content: ${needle}`);
  }
});

test('every marked copy-pasteable guide example passes validate and generate-yail', (t) => {
  assert.ok(fs.existsSync(GUIDE), 'docs/AUTHORING_GUIDE.md must exist');
  const markdown = fs.readFileSync(GUIDE, 'utf8');
  const examples = extractExamples(markdown);

  assert.deepEqual(
    examples.map((example) => example.id),
    [...EXPECTED_EXAMPLES.keys()],
    'marked examples must match the expected complete template set'
  );

  for (const example of examples) {
    const { dir, screenDir } = tempProject(t, example.id);
    const scmPath = path.join(screenDir, 'Screen1.scm');
    const bkyPath = path.join(screenDir, 'Screen1.bky');
    fs.writeFileSync(scmPath, `${example.scm}\n`);
    fs.writeFileSync(bkyPath, `${example.bky}\n`);

    assert.ok(example.scm.startsWith('#|\n$JSON\n'), `${example.id}: bad .scm wrapper header`);
    const parsed = parseScm(example.scm);
    const formVersion = BY_NAME.get('Form').version;
    assert.equal(
      String(parsed.formObject.Properties.$Version),
      String(formVersion),
      `${example.id}: Form $Version must match simple_components.json`
    );
    assert.ok(String(parsed.formObject.YaVersion || '').trim().length > 0);
    for (const component of parsed.components) {
      const descriptor = BY_NAME.get(component.type);
      assert.ok(descriptor, `${example.id}: unknown component type ${component.type}`);
      assert.equal(
        String(component.version),
        String(descriptor.version),
        `${example.id}: ${component.type} $Version must match simple_components.json`
      );
    }

    const validateResult = runCli(['validate', dir]);
    assert.equal(
      validateResult.status,
      0,
      `${example.id}: validate failed\nstdout:\n${validateResult.stdout}\nstderr:\n${validateResult.stderr}`
    );
    assert.match(validateResult.stdout, /Validation OK/);

    const outPath = path.join(dir, 'guide.generated.yail');
    const generateResult = runCli(['generate-yail', dir, '--out', outPath]);
    assert.equal(
      generateResult.status,
      0,
      `${example.id}: generate-yail failed\nstdout:\n${generateResult.stdout}\nstderr:\n${generateResult.stderr}`
    );
    assert.match(generateResult.stdout, /Generated/);
    assert.ok(fs.existsSync(outPath), `${example.id}: generated .yail was not written`);
    const yail = fs.readFileSync(outPath, 'utf8');
    assert.match(yail, /\(define-form com\.example\.guide\.Screen1 Screen1 #f\)/);
    assert.match(yail, /\(define-event /);
    assert.ok(
      yail.includes(EXPECTED_EXAMPLES.get(example.id)),
      `${example.id}: generated YAIL did not contain expected content`
    );
  }
});
