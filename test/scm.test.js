'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseScm, collectComponents } = require('../src/scm');

const MINIMAL = {
  YaVersion: '76',
  Source: 'Form',
  Properties: {
    $Name: 'Screen1',
    $Type: 'Form',
    $Version: '10',
    Uuid: '0',
    Title: 'Screen1',
  },
};

function wrap(obj, { crlf = false } = {}) {
  const text = '#|\n$JSON\n' + JSON.stringify(obj) + '\n|#';
  return crlf ? text.replace(/\n/g, '\r\n') : text;
}

test('parseScm strips the $JSON wrapper and exposes form metadata', () => {
  const parsed = parseScm(wrap(MINIMAL));
  assert.equal(parsed.formName, 'Screen1');
  assert.equal(parsed.formObject.Source, 'Form');
  assert.deepEqual(JSON.parse(parsed.jsonText), MINIMAL);
  assert.equal(parsed.components.length, 1);
  assert.deepEqual(parsed.components[0].name, 'Screen1');
});

test('parseScm normalizes CRLF like upstream FormPropertiesAnalyzer', () => {
  const parsed = parseScm(wrap(MINIMAL, { crlf: true }));
  assert.equal(parsed.formName, 'Screen1');
  assert.deepEqual(JSON.parse(parsed.jsonText), MINIMAL);
});

test('parseScm uses the last wrapper markers', () => {
  const source = '#|\n$JSON\nnot json\n|#\n' + wrap(MINIMAL) + '\n';
  const parsed = parseScm(source);
  assert.equal(parsed.formName, 'Screen1');
});

test('parseScm rejects malformed wrappers and JSON', () => {
  assert.throws(() => parseScm(JSON.stringify(MINIMAL)), /missing "#\|\\n\$JSON\\n" header/);
  assert.throws(() => parseScm('#|\n$JSON\n{}\n'), /missing "\\n\|#" footer/);
  assert.throws(() => parseScm('#|\n$JSON\n{ bad json\n|#'), /could not be parsed/);
});

test('parseScm rejects missing properties, form name, and non-Form types', () => {
  assert.throws(() => parseScm(wrap({ Source: 'Form' })), /missing Properties/);
  assert.throws(
    () => parseScm(wrap({ Source: 'Form', Properties: { $Type: 'Form' } })),
    /missing Properties\.\$Name/
  );
  assert.throws(
    () => parseScm(wrap({ Source: 'Form', Properties: { $Name: 'Screen1' } })),
    /missing Properties\.\$Type/
  );
  assert.throws(
    () =>
      parseScm(
        wrap({
          Source: 'Form',
          Properties: { $Name: 'Screen1', $Type: 'Button', $Version: '1' },
        })
      ),
    /must be "Form"/
  );
});

test('collectComponents walks nested $Components', () => {
  const properties = {
    $Name: 'Screen1',
    $Type: 'Form',
    $Components: [
      {
        $Name: 'Arr1',
        $Type: 'HorizontalArrangement',
        Uuid: '-1',
        $Components: [{ $Name: 'Btn1', $Type: 'Button', Uuid: '-2' }],
      },
    ],
  };
  const components = collectComponents(properties);
  assert.deepEqual(components.map((component) => component.name), ['Screen1', 'Arr1', 'Btn1']);
  assert.deepEqual(components.map((component) => component.type), [
    'Form',
    'HorizontalArrangement',
    'Button',
  ]);
});
