'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const {
  VENDOR_DIR,
  UPSTREAM_COMMIT,
  BLOCKLY_VERSION,
  getScriptOrder,
  assertVendor,
} = require('../src/upstream');

test('vendor assets are pinned under vendor/appinventor and all scripts exist', () => {
  assert.equal(UPSTREAM_COMMIT, '7109052d8fd0dac78c54d3bf711e00d787ea04ce');
  assert.equal(BLOCKLY_VERSION, '13.5.1');
  assert.doesNotThrow(() => assertVendor());
  for (const file of getScriptOrder()) {
    assert.ok(fs.existsSync(file), `missing ${file}`);
    assert.ok(file.startsWith(VENDOR_DIR), `script not under vendor dir: ${file}`);
  }
  assert.ok(fs.existsSync(`${VENDOR_DIR}/simple_components.json`));
  assert.ok(fs.existsSync(`${VENDOR_DIR}/src/blocklyeditor/generators/yail.js`));
  assert.ok(fs.existsSync(`${VENDOR_DIR}/src/blocklyeditor/component_database.js`));
  assert.ok(fs.existsSync(`${VENDOR_DIR}/src/blocklyeditor/versioning.js`));
});
