'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'verify-build.js');
const TOOLCHAIN = path.join(ROOT, '.toolchain', 'buildserver');
const TOOLCHAIN_JAR = path.join(TOOLCHAIN, 'run', 'lib', 'BuildServer.jar');

const enabled = process.env.AI2CLI_BUILD_INTEGRATION === '1';
const skipReason = !enabled
  ? 'set AI2CLI_BUILD_INTEGRATION=1 to run the real buildserver integration test'
  : !fs.existsSync(TOOLCHAIN_JAR)
    ? 'buildserver toolchain is not provisioned'
    : false;

test(
  'Phase 0 verifier builds a real sample APK and reports metrics',
  { skip: skipReason, timeout: 180000 },
  () => {
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--ext', 'apk', '--project', path.join(ROOT, 'examples', 'sample-project')],
      {
        encoding: 'utf8',
        timeout: 180000,
        maxBuffer: 16 * 1024 * 1024,
      }
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.ext, 'apk');
    assert.equal(report.skipped, false);
    assert.equal(report.toolchain.ready, true);
    assert.ok(report.build.durationMs >= 0);
    assert.ok(report.build.bytes > 0);
    assert.match(report.build.sha256, /^[0-9a-f]{64}$/);
    assert.ok(report.build.entries.some((entry) => entry.name === 'AndroidManifest.xml'));
    assert.ok(report.build.entries.some((entry) => entry.name === 'classes.dex'));
    assert.equal(report.verification.ok, true);
  }
);
