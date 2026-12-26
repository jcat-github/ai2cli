'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  parseArgs,
  directoryStats,
  artifactEntries,
  findAndroidTools,
  verifyArtifact,
} = require('../scripts/verify-build');
const { createZip } = require('../src/zip');

function makeTemp(prefix = 'ai2cli-verify-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('verify-build parseArgs handles defaults and explicit options', () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.ext, 'apk');
  assert.match(defaults.project, /examples[\\/]sample-project$/);
  assert.equal(defaults.skipIfUnavailable, false);

  const parsed = parseArgs([
    '--project',
    '/tmp/my-project',
    '--ext',
    'aab',
    '--toolchain',
    '/tmp/toolchain',
    '--java',
    '/tmp/jdk/bin/java',
    '--dex-cache',
    '/tmp/dex',
    '--android-tools',
    '/tmp/android-tools',
    '--sdk-classpath',
    '/tmp/sdk-classpath',
    '--skip-if-unavailable',
    '--verbose',
  ]);
  assert.equal(parsed.project, '/tmp/my-project');
  assert.equal(parsed.ext, 'aab');
  assert.equal(parsed.toolchainDir, '/tmp/toolchain');
  assert.equal(parsed.javaPath, '/tmp/jdk/bin/java');
  assert.equal(parsed.dexCacheDir, '/tmp/dex');
  assert.equal(parsed.androidToolsDir, '/tmp/android-tools');
  assert.equal(parsed.sdkClasspathDir, '/tmp/sdk-classpath');
  assert.equal(parsed.skipIfUnavailable, true);
  assert.equal(parsed.verbose, true);
  assert.throws(() => parseArgs(['--ext', 'zip']), /Unsupported extension/);
  assert.throws(() => parseArgs(['--toolchain']), /requires a value/);
});

test('verify-build directoryStats sums nested regular files and tolerates missing dirs', () => {
  const tmp = makeTemp();
  fs.mkdirSync(path.join(tmp, 'nested', 'deeper'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'a.bin'), Buffer.alloc(10));
  fs.writeFileSync(path.join(tmp, 'nested', 'b.bin'), Buffer.alloc(20));
  fs.writeFileSync(path.join(tmp, 'nested', 'deeper', 'c.bin'), Buffer.alloc(5));

  const stats = directoryStats(tmp);
  assert.equal(stats.exists, true);
  assert.equal(stats.files, 3);
  assert.equal(stats.bytes, 35);
  assert.deepEqual(directoryStats(path.join(tmp, 'missing')), {
    exists: false,
    bytes: 0,
    files: 0,
  });
});

test('verify-build artifactEntries lists files sorted by name with sizes', () => {
  const zip = createZip([
    { name: 'b.txt', data: Buffer.from('hello') },
    { name: 'a.txt', data: Buffer.from('xy') },
  ]);
  assert.deepEqual(artifactEntries(zip), [
    { name: 'a.txt', bytes: 2 },
    { name: 'b.txt', bytes: 5 },
  ]);
});

test('verify-build findAndroidTools finds direct and platform-layout tools', () => {
  const tmp = makeTemp();
  const toolsRoot = path.join(tmp, 'tools');
  fs.mkdirSync(path.join(toolsRoot, 'linux'), { recursive: true });
  fs.writeFileSync(path.join(toolsRoot, 'linux', 'aapt2'), 'aapt2');
  fs.writeFileSync(path.join(toolsRoot, 'linux', 'zipalign'), 'zipalign');
  fs.writeFileSync(path.join(toolsRoot, 'apksigner.jar'), 'apksigner');
  fs.writeFileSync(path.join(toolsRoot, 'bundletool.jar'), 'bundletool');

  const toolchainDir = path.join(tmp, 'toolchain');
  fs.mkdirSync(toolchainDir, { recursive: true });
  const tools = findAndroidTools(toolchainDir, { androidToolsDir: toolsRoot });
  assert.equal(tools.root, toolsRoot);
  assert.equal(tools.apksigner, path.join(toolsRoot, 'apksigner.jar'));
  assert.equal(tools.bundletool, path.join(toolsRoot, 'bundletool.jar'));
  if (process.platform === 'linux') {
    assert.equal(tools.aapt2, path.join(toolsRoot, 'linux', 'aapt2'));
    assert.equal(tools.zipalign, path.join(toolsRoot, 'linux', 'zipalign'));
  }
  assert.equal(findAndroidTools(toolchainDir, { androidToolsDir: path.join(tmp, 'none') }), null);
});

test('verify-build verifyArtifact skips optional checks when tools are absent', () => {
  const tools = {
    root: '/tmp/tools',
    aapt2: null,
    zipalign: null,
    apksigner: null,
    bundletool: null,
  };
  const apk = verifyArtifact({
    artifactPath: '/tmp/app.apk',
    ext: 'apk',
    javaPath: 'java',
    tools,
  });
  assert.equal(apk.available, true);
  assert.equal(apk.ok, true);
  assert.equal(apk.checks.length, 3);
  assert.ok(apk.checks.every((check) => check.skipped));

  const aab = verifyArtifact({
    artifactPath: '/tmp/app.aab',
    ext: 'aab',
    javaPath: 'java',
    tools,
  });
  assert.equal(aab.ok, true);
  assert.equal(aab.checks.length, 4);
  assert.ok(aab.checks.every((check) => check.skipped));

  const missing = verifyArtifact({
    artifactPath: '/tmp/app.apk',
    ext: 'apk',
    javaPath: 'java',
    tools: null,
  });
  assert.equal(missing.available, false);
  assert.equal(missing.skipped, true);
  assert.equal(missing.ok, true);
});
