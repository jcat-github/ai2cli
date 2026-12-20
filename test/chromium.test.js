'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { generateYail } = require('../src/generate');
const { findChromiumExecutable } = require('../src/chromium');

const executable = findChromiumExecutable();
const FIXTURES = path.join(__dirname, 'fixtures', 'upstream');

test(
  'chromium fallback runtime generates YAIL from the same vendored scripts',
  { skip: executable ? false : 'No Chromium executable available (set AI2CLI_CHROME)' },
  async () => {
    const result = await generateYail({
      scmPath: path.join(FIXTURES, 'clock', 'Screen1.scm'),
      bkyPath: path.join(FIXTURES, 'clock', 'Screen1.bky'),
      packageName: 'fakepackagename',
      runtime: 'chromium',
    });
    assert.equal(result.runtime, 'chromium');
    assert.match(result.code, /\(define-event Button1 Click\(\)/);
    assert.match(result.code, /\(init-runtime\)/);
  }
);
