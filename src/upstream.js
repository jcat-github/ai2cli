'use strict';

const fs = require('fs');
const path = require('path');

// Pinned upstream: mit-cml/appinventor-sources
// The modified Blockly fork is vendored inside that repository at appinventor/lib/blockly.
const UPSTREAM_REPO = 'https://github.com/mit-cml/appinventor-sources';
const UPSTREAM_COMMIT = '7109052d8fd0dac78c54d3bf711e00d787ea04ce';
const BLOCKLY_VERSION = '13.5.1';

const VENDOR_DIR = path.resolve(__dirname, '..', 'vendor', 'appinventor');

// Same bundled static plugins the upstream Karma harness loads after blockly-all.js.
const PLUGIN_FILES = [
  'scroll-options-13.5.1.min.js',
  'workspace-search-13.5.1.min.js',
  'block-dynamic-connection-13.5.1.min.js',
  'blockly-field-colour-13.5.1.min.js',
  'workspace-multiselect-pr154-4ae05c1.min.js',
];

function getScriptOrder() {
  return [
    path.join(VENDOR_DIR, 'msg', 'messages.nocache.js'),
    path.join(VENDOR_DIR, 'blockly-all.js'),
    path.join(VENDOR_DIR, 'component-types.js'),
    ...PLUGIN_FILES.map((file) => path.join(VENDOR_DIR, 'plugins', file)),
  ];
}

function assertVendor() {
  const missing = getScriptOrder().filter((file) => !fs.existsSync(file));
  if (missing.length) {
    throw new Error(
      'Vendored upstream assets missing: ' +
        missing.join(', ') +
        '. Re-provision the vendor directory (see vendor/UPSTREAM.md).'
    );
  }
}

module.exports = {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT,
  BLOCKLY_VERSION,
  VENDOR_DIR,
  PLUGIN_FILES,
  getScriptOrder,
  assertVendor,
};
