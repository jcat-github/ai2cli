'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { generateYail } = require('../src/generate');
const {
  findChromiumExecutable,
  generateWithChromium,
  DEFAULT_CHROMIUM_TIMEOUT_MS,
} = require('../src/chromium');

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

test('chromium fallback is bounded by timeout and cancellation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-chromium-timeout-'));
  const fakeExecutable = path.join(dir, 'fake-chrome');
  fs.writeFileSync(fakeExecutable, '');
  const originalChrome = process.env.AI2CLI_CHROME;
  const originalLoad = Module._load;
  process.env.AI2CLI_CHROME = fakeExecutable;
  Module._load = function (request) {
    if (request === 'playwright-core') {
      return {
        chromium: {
          launch: () => new Promise(() => {}),
        },
      };
    }
    return originalLoad.apply(this, arguments);
  };
  const args = {
    formName: 'Screen1',
    formJsonText: '{}',
    formObject: { Properties: {} },
    bkyXml: '<xml></xml>',
    packageName: 'fakepackagename',
    forRepl: true,
  };
  // generateWithChromium unrefs its timeout timer; keep the test event loop
  // alive so the timeout is observed even when running this test alone.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    assert.ok(DEFAULT_CHROMIUM_TIMEOUT_MS > 0);
    await assert.rejects(
      generateWithChromium({ ...args, timeoutMs: 50 }),
      /Chromium fallback timed out/
    );
    const controller = new AbortController();
    const cancelled = generateWithChromium({
      ...args,
      timeoutMs: 10000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(cancelled, /Chromium fallback was cancelled/);
  } finally {
    clearInterval(keepAlive);
    Module._load = originalLoad;
    if (originalChrome === undefined) {
      delete process.env.AI2CLI_CHROME;
    } else {
      process.env.AI2CLI_CHROME = originalChrome;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
