'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { PassThrough } = require('stream');

const { createZip, readZip, crc32 } = require('../src/zip');
const { packageToolchain } = require('../scripts/package-toolchain');
const {
  resolveToolchain,
  installToolchain,
  validateToolchainDir,
  verifyToolchainArchive,
  validateSdkPayloadDir,
  defaultCacheRoot,
  toolchainFingerprint,
  defaultDexCacheDir,
  resolveDexCacheDir,
  defaultInstallVariant,
  promptSdkLicense,
  sdkLicenseNotice,
  ToolchainError,
} = require('../src/toolchain');
const { buildProject } = require('../src/build');
const { runDoctor } = require('../src/inspect');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const LICENSE_ROOT = path.join(ROOT, 'scripts', 'toolchain-licenses');
const COMMIT = '7109052d8fd0dac78c54d3bf711e00d787ea04ce';
const PLATFORM = `${process.platform}-${process.arch}`;
const HOST_TOOL_DIR = { linux: 'linux', darwin: 'mac', win32: 'windows' }[process.platform];

function tempDir(t, prefix = 'ai2cli-toolchain-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function envWithoutAndroidSdk(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;
  return env;
}

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    env: envWithoutAndroidSdk(options.env || {}),
  });
}

function makeJar(entries) {
  return createZip(
    entries.map((entry) => ({
      name: entry.name,
      data: Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data),
    }))
  );
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makeRawZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.data || '');
    const mode = entry.mode === undefined ? 0o100644 : entry.mode;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localChunks, centralDirectory, eocd]);
}

/**
 * Create a fake provisioned toolchain source with an OSS-only packageable
 * layout, then package it and produce the external SDK overlay.
 */
function makePackagedFixture(t, options = {}) {
  const root = tempDir(t, 'ai2cli-toolchain-fixture-');
  const sourceDir = path.join(root, 'source');
  const libDir = path.join(sourceDir, 'run', 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  fs.mkdirSync(path.join(sourceDir, 'licenses'), { recursive: true });
  const sdkFiles = {
    'files/android.jar': Buffer.from('FAKE-ANDROID-SDK'),
    'tools/apksigner.jar': Buffer.from('FAKE-APKSIGNER'),
    'tools/bundletool.jar': Buffer.from('FAKE-BUNDLETOOL'),
    'tools/d8.jar': Buffer.from('FAKE-D8'),
    'tools/dx.jar': Buffer.from('FAKE-DX'),
    'tools/org.apache.http.legacy.jar': Buffer.from('FAKE-HTTP-LEGACY'),
  };
  if (HOST_TOOL_DIR) {
    sdkFiles[`tools/${HOST_TOOL_DIR}/aapt2`] = Buffer.from('FAKE-AAPT2');
    sdkFiles[`tools/${HOST_TOOL_DIR}/zipalign`] = Buffer.from('FAKE-ZIPALIGN');
  }
  const buildServerEntries = [
    { name: 'com/google/appinventor/buildserver/Main.class', data: 'fake-main-class' },
    { name: 'files/AndroidRuntime.jar', data: makeJar([{ name: 'AndroidRuntime.class', data: 'runtime' }]) },
    ...Object.entries(sdkFiles).map(([name, data]) => ({ name, data })),
  ];
  fs.writeFileSync(
    path.join(libDir, 'BuildServer.jar'),
    makeJar(options.buildServerEntries || buildServerEntries)
  );
  fs.writeFileSync(
    path.join(libDir, 'oss-lib.jar'),
    makeJar([{ name: 'META-INF/LICENSE.txt', data: 'embedded license' }, { name: 'Oss.class', data: 'oss' }])
  );
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(sourceDir, 'licenses', 'appinventor-LICENSE.txt'));
  fs.writeFileSync(
    path.join(sourceDir, 'manifest.json'),
    JSON.stringify({
      schema: 1,
      upstreamRepo: 'https://github.com/mit-cml/appinventor-sources.git',
      upstreamCommit: COMMIT,
      platform: process.platform,
      arch: process.arch,
    })
  );
  const catalogPath = path.join(root, 'catalog.json');
  fs.writeFileSync(
    catalogPath,
    JSON.stringify({
      schema: 1,
      jars: {
        'BuildServer.jar': { spdx: 'Apache-2.0', licenseText: 'Apache-2.0.txt' },
        'oss-lib.jar': { spdx: 'Apache-2.0', licenseText: null },
      },
    })
  );
  const archivePath = path.join(root, 'toolchain.zip');
  const sdkOutDir = path.join(root, 'sdk-overlay');
  const variant = options.variant || 'full';
  const platform = options.platform || PLATFORM;
  const report = packageToolchain({
    sourceDir,
    outPath: archivePath,
    sdkOutDir,
    catalogPath,
    licenseRoot: LICENSE_ROOT,
    variant,
    platform,
  });
  const metadataPath = path.join(root, 'release.json');
  const archives = {};
  for (const metadataVariant of options.metadataVariants || [variant]) {
    archives[metadataVariant] = options.publish === false
      ? {}
      : {
          [platform]: {
            url: 'https://example.invalid/toolchain.zip',
            sha256:
              metadataVariant === variant ? options.checksum || report.archiveSha256 : 'f'.repeat(64),
            bytes: report.archiveBytes,
          },
        };
  }
  fs.writeFileSync(
    metadataPath,
    JSON.stringify({
      schema: 1,
      upstreamCommit: COMMIT,
      archives,
    })
  );
  return { root, sourceDir, archivePath, sdkOutDir, metadataPath, report, sdkFiles, variant, platform };
}

function makeLegacyToolchain(dir) {
  const libDir = path.join(dir, 'run', 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(path.join(libDir, 'BuildServer.jar'), 'legacy-buildserver-jar');
  return dir;
}

function makeSchema2Toolchain(dir, options = {}) {
  const libDir = path.join(dir, 'run', 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  const jar = Buffer.from(options.jar || 'schema2-buildserver-jar');
  fs.writeFileSync(path.join(libDir, 'BuildServer.jar'), jar);
  const manifest = {
    schema: 2,
    variant: options.variant || 'full',
    platform: options.platform || PLATFORM,
    capabilities: options.capabilities || ['apk', 'aab'],
    upstreamCommit: options.upstreamCommit || COMMIT,
    buildServer: { path: 'run/lib/BuildServer.jar', sha256: sha256(jar), bytes: jar.length },
    files: [{ path: 'run/lib/BuildServer.jar', bytes: jar.length, sha256: sha256(jar) }],
    sdkPayload: { required: options.sdkRequired !== false, entries: options.sdkEntries || [] },
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

test('default user cache root follows OS conventions', () => {
  assert.equal(
    defaultCacheRoot({ HOME: '/home/u', XDG_CACHE_HOME: '/x' }, 'linux'),
    path.join('/x', 'ai2cli')
  );
  assert.equal(
    defaultCacheRoot({ HOME: '/home/u' }, 'linux'),
    path.join('/home/u', '.cache', 'ai2cli')
  );
  assert.equal(
    defaultCacheRoot({ HOME: '/home/u' }, 'darwin'),
    path.join('/home/u', 'Library', 'Caches', 'ai2cli')
  );
  assert.equal(
    defaultCacheRoot({ USERPROFILE: 'C:\\Users\\u', LOCALAPPDATA: 'C:\\Local' }, 'win32'),
    path.join('C:\\Local', 'ai2cli', 'cache')
  );
});

test('toolchain fingerprint scopes the default DEX cache by commit, variant, and payload', (t) => {
  const root = tempDir(t);
  const cacheRoot = path.join(root, 'cache');
  const dirA = path.join(root, 'toolchain-a');
  makeSchema2Toolchain(dirA, { sdkRequired: false, jar: 'buildserver-a' });
  const toolchainA = validateToolchainDir(dirA, { platformId: PLATFORM });
  const fingerprintA = toolchainFingerprint(toolchainA);
  assert.match(fingerprintA, /^[0-9a-f]{64}$/);
  const defaultA = defaultDexCacheDir(toolchainA, { cacheRoot, env: {} });
  assert.equal(defaultA, path.join(cacheRoot, 'dex', fingerprintA));
  // Resolving the cache path must not create it; build creates it lazily.
  assert.equal(fs.existsSync(defaultA), false);
  assert.equal(fs.existsSync(path.join(cacheRoot, 'dex')), false);
  // Same toolchain re-resolved has the same stable fingerprint.
  assert.equal(
    toolchainFingerprint(validateToolchainDir(dirA, { platformId: PLATFORM })),
    fingerprintA
  );

  // A different BuildServer.jar, variant, upstream commit, or SDK payload must
  // map to a different cache directory.
  const dirB = path.join(root, 'toolchain-b');
  makeSchema2Toolchain(dirB, { sdkRequired: false, jar: 'buildserver-b' });
  const fingerprintB = toolchainFingerprint(
    validateToolchainDir(dirB, { platformId: PLATFORM })
  );
  assert.notEqual(fingerprintB, fingerprintA);

  const dirVariant = path.join(root, 'toolchain-apk');
  makeSchema2Toolchain(dirVariant, {
    sdkRequired: false,
    variant: 'apk',
    capabilities: ['apk'],
  });
  const fingerprintVariant = toolchainFingerprint(
    validateToolchainDir(dirVariant, { platformId: PLATFORM })
  );
  assert.notEqual(fingerprintVariant, fingerprintA);

  const dirCommit = path.join(root, 'toolchain-commit');
  makeSchema2Toolchain(dirCommit, {
    sdkRequired: false,
    upstreamCommit: '0'.repeat(40),
  });
  const fingerprintCommit = toolchainFingerprint(
    validateToolchainDir(dirCommit, { platformId: PLATFORM })
  );
  assert.notEqual(fingerprintCommit, fingerprintA);

  const dirSdk = path.join(root, 'toolchain-sdk');
  makeSchema2Toolchain(dirSdk, {
    sdkRequired: false,
    sdkEntries: [{ path: 'tools/d8.jar', sha256: 'a'.repeat(64) }],
  });
  const fingerprintSdk = toolchainFingerprint(
    validateToolchainDir(dirSdk, { platformId: PLATFORM })
  );
  assert.notEqual(fingerprintSdk, fingerprintA);
});

test('legacy toolchains still get a stable default DEX cache fingerprint', (t) => {
  const root = tempDir(t);
  const cacheRoot = path.join(root, 'cache');
  const legacyDir = makeLegacyToolchain(path.join(root, 'legacy-a'));
  const legacy = validateToolchainDir(legacyDir, { platformId: PLATFORM });
  assert.equal(legacy.legacy, true);
  const fingerprint = toolchainFingerprint(legacy);
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(
    defaultDexCacheDir(legacy, { cacheRoot, env: {} }),
    path.join(cacheRoot, 'dex', fingerprint)
  );
  // Stable across repeated resolution of the same legacy directory.
  assert.equal(
    toolchainFingerprint(validateToolchainDir(legacyDir, { platformId: PLATFORM })),
    fingerprint
  );
  // A different legacy BuildServer.jar gets a different fingerprint.
  const legacyDirB = makeLegacyToolchain(path.join(root, 'legacy-b'));
  fs.writeFileSync(
    path.join(legacyDirB, 'run', 'lib', 'BuildServer.jar'),
    'different-legacy-buildserver-jar'
  );
  const legacyB = validateToolchainDir(legacyDirB, { platformId: PLATFORM });
  assert.notEqual(toolchainFingerprint(legacyB), fingerprint);
});

test('toolchain fingerprint follows the actual SDK payload (d8/tool) hashes', (t) => {
  const root = tempDir(t);
  const toolchainDir = path.join(root, 'toolchain');
  makeSchema2Toolchain(toolchainDir, {
    sdkEntries: [{ path: 'files/android.jar', sha256: 'a'.repeat(64) }],
  });
  const sdkA = path.join(root, 'sdk-a');
  const sdkB = path.join(root, 'sdk-b');
  for (const [dir, content] of [
    [sdkA, 'SDK-PAYLOAD-A'],
    [sdkB, 'SDK-PAYLOAD-B'],
  ]) {
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'files', 'android.jar'), content);
  }
  const fingerprintA = toolchainFingerprint(
    validateToolchainDir(toolchainDir, { platformId: PLATFORM, sdkClasspathDir: sdkA })
  );
  const fingerprintB = toolchainFingerprint(
    validateToolchainDir(toolchainDir, { platformId: PLATFORM, sdkClasspathDir: sdkB })
  );
  assert.notEqual(fingerprintA, fingerprintB);
  assert.equal(
    toolchainFingerprint(
      validateToolchainDir(toolchainDir, { platformId: PLATFORM, sdkClasspathDir: sdkA })
    ),
    fingerprintA
  );
});

test('DEX cache override precedence: --dex-cache, then AI2CLI_DEX_CACHE, then scoped default', (t) => {
  const root = tempDir(t);
  const cacheRoot = path.join(root, 'cache');
  const legacyDir = makeLegacyToolchain(path.join(root, 'legacy'));
  const toolchain = validateToolchainDir(legacyDir, { platformId: PLATFORM });
  const flagDir = path.join(root, 'flag-dex');
  const envDir = path.join(root, 'env-dex');
  const scoped = path.join(cacheRoot, 'dex', toolchainFingerprint(toolchain));

  assert.equal(
    resolveDexCacheDir(toolchain, {
      cacheRoot,
      env: { AI2CLI_DEX_CACHE: envDir },
    }),
    path.resolve(envDir)
  );
  assert.equal(
    resolveDexCacheDir(toolchain, {
      cacheRoot,
      dexCacheDir: flagDir,
      env: { AI2CLI_DEX_CACHE: envDir },
    }),
    path.resolve(flagDir)
  );
  assert.equal(resolveDexCacheDir(toolchain, { cacheRoot, env: {} }), scoped);
});

test('resolver precedence: explicit --toolchain, then user cache, then legacy fallback', (t) => {
  const root = tempDir(t);
  const cacheRoot = path.join(root, 'cache');
  const legacyDir = makeLegacyToolchain(path.join(root, 'legacy'));
  const explicitDir = makeLegacyToolchain(path.join(root, 'explicit'));
  const installDir = path.join(cacheRoot, 'toolchain', COMMIT, 'full', PLATFORM);

  // No cache and no explicit -> legacy fallback.
  const legacy = resolveToolchain({ cacheRoot, legacyDir, env: {} });
  assert.equal(legacy.source, 'legacy');
  assert.equal(legacy.dir, legacyDir);
  assert.equal(legacy.legacy, true);
  assert.deepEqual(legacy.capabilities, ['apk', 'aab']);

  // User cache install wins over legacy.
  makeSchema2Toolchain(installDir, { sdkRequired: false });
  const cached = resolveToolchain({ cacheRoot, legacyDir, env: {} });
  assert.equal(cached.source, 'user-cache');
  assert.equal(cached.dir, installDir);
  assert.equal(cached.variant, 'full');

  // Explicit wins over the user cache and legacy.
  const explicit = resolveToolchain({ toolchainDir: explicitDir, cacheRoot, legacyDir, env: {} });
  assert.equal(explicit.source, 'explicit');
  assert.equal(explicit.dir, explicitDir);
});

test('buildProject refuses an explicit toolchain that lacks the requested capability', async (t) => {
  const root = tempDir(t);
  const toolchainDir = path.join(root, 'apk-only');
  makeSchema2Toolchain(toolchainDir, {
    variant: 'apk',
    capabilities: ['apk'],
    sdkRequired: false,
  });
  const sample = path.join(ROOT, 'examples', 'sample-project');
  const project = path.join(root, 'sample');
  fs.cpSync(sample, project, { recursive: true });
  let runnerCalled = false;
  const runner = () => {
    runnerCalled = true;
    return { status: 0, stdout: '', stderr: '' };
  };
  await assert.rejects(
    buildProject({
      target: project,
      ext: 'aab',
      outPath: path.join(root, 'out.aab'),
      toolchainDir,
      tmpRoot: path.join(root, 'work'),
      runner,
    }),
    /does not support AAB builds[\s\S]*toolchain install --variant full/i
  );
  assert.equal(runnerCalled, false);
});

test('manifest capabilities are authoritative for each variant', (t) => {
  const root = tempDir(t);

  const apkWithAab = path.join(root, 'apk-aab');
  makeSchema2Toolchain(apkWithAab, { variant: 'apk', capabilities: ['apk', 'aab'] });
  assert.throws(
    () => validateToolchainDir(apkWithAab, { platformId: PLATFORM }),
    /capabilities \[apk, aab\] do not match variant "apk"/
  );

  const fullWithoutAab = path.join(root, 'full-apk');
  makeSchema2Toolchain(fullWithoutAab, { variant: 'full', capabilities: ['apk'] });
  assert.throws(
    () => validateToolchainDir(fullWithoutAab, { platformId: PLATFORM }),
    /capabilities \[apk\] do not match variant "full"/
  );

  const unknownVariant = path.join(root, 'unknown-variant');
  makeSchema2Toolchain(unknownVariant, { variant: 'mystery', capabilities: ['apk'] });
  assert.throws(
    () => validateToolchainDir(unknownVariant, { platformId: PLATFORM }),
    /unsupported variant "mystery"/
  );
});

test('installed apk-only variant rejects AAB before spawning Java with an actionable command', async (t) => {
  const fixture = makePackagedFixture(t, { variant: 'apk' });
  const cacheRoot = path.join(fixture.root, 'cache');
  const installed = await installToolchain({
    from: fixture.archivePath,
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.equal(installed.variant, 'apk');
  assert.deepEqual(installed.capabilities, ['apk']);

  const apkToolchain = resolveToolchain({
    cacheRoot,
    legacyDir: path.join(fixture.root, 'none'),
    capability: 'apk',
    env: {},
  });
  assert.equal(apkToolchain.variant, 'apk');
  assert.deepEqual(apkToolchain.capabilities, ['apk']);

  const sample = path.join(ROOT, 'examples', 'sample-project');
  const project = path.join(fixture.root, 'sample');
  fs.cpSync(sample, project, { recursive: true });
  let runnerCalled = false;
  await assert.rejects(
    buildProject({
      target: project,
      ext: 'aab',
      outPath: path.join(fixture.root, 'out.aab'),
      cacheRoot,
      env: {},
      tmpRoot: path.join(fixture.root, 'work'),
      runner: () => {
        runnerCalled = true;
        return { status: 0, stdout: '', stderr: '' };
      },
    }),
    /does not support AAB builds[\s\S]*toolchain install --variant full[\s\S]*--aab/i
  );
  assert.equal(runnerCalled, false);

  // The apk and full variants (same buildserver, different SDK payload) get
  // distinct DEX cache fingerprints.
  const fullFixture = makePackagedFixture(t, { variant: 'full' });
  const fullCache = path.join(fullFixture.root, 'cache');
  const fullInstalled = await installToolchain({
    from: fullFixture.archivePath,
    sdkPath: fullFixture.sdkOutDir,
    cacheRoot: fullCache,
    releaseMetadataPath: fullFixture.metadataPath,
    env: {},
  });
  const fullToolchain = resolveToolchain({
    cacheRoot: fullCache,
    legacyDir: path.join(fullFixture.root, 'none'),
    capability: 'aab',
    env: {},
  });
  assert.equal(fullInstalled.variant, 'full');
  assert.notEqual(toolchainFingerprint(apkToolchain), toolchainFingerprint(fullToolchain));
});

test('schema 2 manifest missing/corrupt/invalid fields are rejected', (t) => {
  const root = tempDir(t);
  const missing = path.join(root, 'missing');
  fs.mkdirSync(path.join(missing, 'run', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(missing, 'run', 'lib', 'BuildServer.jar'), 'jar');
  // Missing manifest on an explicit directory is treated as a legacy directory.
  assert.equal(validateToolchainDir(missing).legacy, true);

  const corrupt = path.join(root, 'corrupt');
  fs.mkdirSync(path.join(corrupt, 'run', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(corrupt, 'run', 'lib', 'BuildServer.jar'), 'jar');
  fs.writeFileSync(path.join(corrupt, 'manifest.json'), '{not json');
  assert.throws(() => validateToolchainDir(corrupt), /Invalid toolchain manifest/);

  const invalid = path.join(root, 'invalid');
  fs.mkdirSync(path.join(invalid, 'run', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(invalid, 'run', 'lib', 'BuildServer.jar'), 'jar');
  fs.writeFileSync(
    path.join(invalid, 'manifest.json'),
    JSON.stringify({ schema: 2, variant: 'full', platform: PLATFORM })
  );
  assert.throws(() => validateToolchainDir(invalid), /missing "upstreamCommit"/);

  const badHash = path.join(root, 'bad-hash');
  const manifest = makeSchema2Toolchain(badHash, { sdkRequired: false });
  manifest.buildServer.sha256 = '0'.repeat(64);
  fs.writeFileSync(path.join(badHash, 'manifest.json'), JSON.stringify(manifest, null, 2));
  assert.throws(() => validateToolchainDir(badHash), /checksum mismatch/);
});

test('toolchain manifests reject unsafe sdkPayload entry paths and invalid digests', (t) => {
  const root = tempDir(t);
  const cases = [
    ['parent traversal', { path: '../escape.jar', sha256: 'a'.repeat(64) }, /unsafe sdkPayload/],
    ['absolute path', { path: '/abs/android.jar', sha256: 'a'.repeat(64) }, /unsafe sdkPayload/],
    ['backslash path', { path: 'tools\\d8.jar', sha256: 'a'.repeat(64) }, /unsafe sdkPayload/],
    ['reserved device name', { path: 'tools/CON', sha256: 'a'.repeat(64) }, /unsafe sdkPayload/],
    ['bad digest', { path: 'tools/d8.jar', sha256: 'not-a-sha256' }, /sha256 digest/],
    ['missing digest', { path: 'tools/d8.jar' }, /sha256 digest/],
    ['directory path', { path: 'tools/', sha256: 'a'.repeat(64) }, /must name a file/],
  ];
  for (const [label, entry, pattern] of cases) {
    const dir = path.join(root, `manifest-${label.replace(/\s+/g, '-')}`);
    makeSchema2Toolchain(dir, { sdkEntries: [entry] });
    assert.throws(() => validateToolchainDir(dir, { platformId: PLATFORM }), pattern, label);
  }

  // Defense in depth: validateSdkPayloadDir rejects traversal even if a caller
  // hands it an unvalidated manifest object.
  assert.throws(
    () =>
      validateSdkPayloadDir(
        root,
        { sdkPayload: { entries: [{ path: '../escape.jar', sha256: 'a'.repeat(64) }] } },
        process.platform
      ),
    /Unsafe SDK payload path/
  );

  const fixture = makePackagedFixture(t);
  const baseEntries = readZip(fs.readFileSync(fixture.archivePath))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const withSdkEntries = (extraEntries) =>
    createZip(
      baseEntries.map((entry) => {
        if (entry.name !== 'manifest.json') {
          return entry;
        }
        const manifest = JSON.parse(entry.data.toString('utf8'));
        manifest.sdkPayload.entries = [...manifest.sdkPayload.entries, ...extraEntries];
        return { name: entry.name, data: Buffer.from(JSON.stringify(manifest, null, 2)) };
      })
    );
  for (const [label, extraEntries, pattern] of [
    [
      'archive traversal entry',
      [{ path: '../../escape.jar', sha256: 'a'.repeat(64) }],
      /unsafe sdkPayload/,
    ],
    [
      'archive bad digest',
      [{ path: 'tools/extra.jar', sha256: 'nope' }],
      /sha256 digest/,
    ],
  ]) {
    assert.throws(
      () =>
        verifyToolchainArchive(withSdkEntries(extraEntries), {
          variant: 'full',
          platformId: PLATFORM,
        }),
      pattern,
      label
    );
  }
});

test('manifests with uppercase SHA-256 digests are compared case-insensitively', async (t) => {
  const root = tempDir(t);
  const dir = path.join(root, 'upper-toolchain');
  const manifest = makeSchema2Toolchain(dir, { sdkRequired: false });
  const upperManifest = {
    ...manifest,
    buildServer: {
      ...manifest.buildServer,
      sha256: manifest.buildServer.sha256.toUpperCase(),
    },
    files: manifest.files.map((record) => ({
      ...record,
      sha256: record.sha256.toUpperCase(),
    })),
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(upperManifest, null, 2));
  const validated = validateToolchainDir(dir, { platformId: PLATFORM });
  assert.equal(validated.manifest.buildServer.sha256, upperManifest.buildServer.sha256);

  const fixture = makePackagedFixture(t, { publish: false });
  const entries = readZip(fs.readFileSync(fixture.archivePath))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const upperEntries = entries.map((entry) => {
    if (entry.name !== 'manifest.json') {
      return entry;
    }
    const archiveManifest = JSON.parse(entry.data.toString('utf8'));
    archiveManifest.buildServer.sha256 = archiveManifest.buildServer.sha256.toUpperCase();
    archiveManifest.files = archiveManifest.files.map((record) => ({
      ...record,
      sha256: record.sha256.toUpperCase(),
    }));
    archiveManifest.sdkPayload.entries = archiveManifest.sdkPayload.entries.map((record) => ({
      ...record,
      sha256: record.sha256.toUpperCase(),
    }));
    return {
      name: entry.name,
      data: Buffer.from(JSON.stringify(archiveManifest, null, 2)),
    };
  });
  const upperArchive = createZip(upperEntries);
  const verified = verifyToolchainArchive(upperArchive, {
    variant: 'full',
    platformId: PLATFORM,
  });
  assert.match(verified.manifest.buildServer.sha256, /^[0-9A-F]{64}$/);

  const upperPath = path.join(fixture.root, 'upper-archive.zip');
  fs.writeFileSync(upperPath, upperArchive);
  const cacheRoot = path.join(fixture.root, 'upper-cache');
  const result = await installToolchain({
    from: upperPath,
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.equal(result.ok, true);
  assert.equal(result.sdk.matchesManifestPayload, true);

  const records = validateSdkPayloadDir(
    fixture.sdkOutDir,
    {
      sdkPayload: {
        entries: [
          {
            path: 'files/android.jar',
            sha256: sha256(fixture.sdkFiles['files/android.jar']).toUpperCase(),
          },
        ],
      },
    },
    process.platform,
    { verifyManifestHash: true }
  );
  assert.equal(records.length, 1);
});

test('resolveToolchain reports a missing cache install and a missing SDK payload clearly', (t) => {
  const root = tempDir(t);
  const cacheRoot = path.join(root, 'cache');
  const legacyDir = path.join(root, 'no-legacy');
  assert.throws(
    () => resolveToolchain({ cacheRoot, legacyDir, env: {} }),
    /toolchain install --sdk/
  );

  const installDir = path.join(cacheRoot, 'toolchain', COMMIT, 'full', PLATFORM);
  makeSchema2Toolchain(installDir, {
    sdkEntries: [{ path: 'files/android.jar', sha256: 'a'.repeat(64) }],
  });
  assert.throws(
    () => resolveToolchain({ cacheRoot, legacyDir, env: {} }),
    /requires an external Android SDK payload/
  );
});

test('installToolchain verifies checksum, extracts atomically, records the SDK, and resolves', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  const result = await installToolchain({
    from: fixture.archivePath,
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.equal(result.ok, true);
  assert.equal(result.variant, 'full');
  assert.equal(result.platform, PLATFORM);
  assert.deepEqual(result.capabilities, ['apk', 'aab']);
  assert.equal(result.archive.sha256, fixture.report.archiveSha256);
  assert.ok(fs.existsSync(path.join(result.toolchainDir, 'run', 'lib', 'BuildServer.jar')));
  assert.ok(fs.existsSync(path.join(result.toolchainDir, 'manifest.json')));
  assert.ok(fs.existsSync(path.join(result.toolchainDir, 'install.json')));
  assert.ok(fs.existsSync(path.join(result.toolchainDir, 'licenses', 'SBOM.json')));
  assert.equal(fs.existsSync(path.join(result.toolchainDir, 'tools')), false);
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'files', 'android.jar')));
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'tools', 'd8.jar')));

  const resolved = resolveToolchain({ cacheRoot, legacyDir: path.join(fixture.root, 'none'), env: {} });
  assert.equal(resolved.source, 'user-cache');
  assert.equal(resolved.variant, 'full');
  assert.deepEqual(resolved.capabilities, ['apk', 'aab']);
  assert.equal(resolved.sdkClasspathDir, result.sdk.dir);
  assert.equal(resolved.dir, result.toolchainDir);
});

test('default install variant prefers apk when a published apk archive exists', () => {
  const entry = { url: 'https://example.invalid/a.zip', sha256: 'a'.repeat(64) };
  assert.equal(
    defaultInstallVariant({ archives: { apk: { [PLATFORM]: entry }, full: { [PLATFORM]: entry } } }, PLATFORM),
    'apk'
  );
  assert.equal(defaultInstallVariant({ archives: { apk: { [PLATFORM]: entry } } }, PLATFORM), 'apk');
  assert.equal(
    defaultInstallVariant({ archives: { full: { [PLATFORM]: entry } } }, PLATFORM),
    'full'
  );
  assert.equal(
    defaultInstallVariant({ archives: { apk: { 'other-platform': entry }, full: {} } }, PLATFORM),
    'full'
  );
  assert.equal(defaultInstallVariant({ archives: {} }, PLATFORM), 'full');
});

test('installToolchain defaults --from to the archive variant and honors explicit selection', async (t) => {
  const apkFixture = makePackagedFixture(t, { variant: 'apk' });
  const cacheRoot = path.join(apkFixture.root, 'cache');
  const result = await installToolchain({
    from: apkFixture.archivePath,
    sdkPath: apkFixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: apkFixture.metadataPath,
    env: {},
  });
  assert.equal(result.variant, 'apk');
  assert.deepEqual(result.capabilities, ['apk']);
  assert.equal(result.sdk.matchesManifestPayload, true);
  assert.ok(
    fs.existsSync(path.join(cacheRoot, 'toolchain', COMMIT, 'apk', PLATFORM, 'manifest.json'))
  );

  const rejectedCache = path.join(apkFixture.root, 'cache-rejected');
  await assert.rejects(
    installToolchain({
      from: apkFixture.archivePath,
      variant: 'full',
      sdkPath: apkFixture.sdkOutDir,
      cacheRoot: rejectedCache,
      releaseMetadataPath: apkFixture.metadataPath,
      env: {},
    }),
    /does not match requested variant/
  );
  assert.equal(fs.existsSync(path.join(rejectedCache, 'toolchain')), false);

  const fullFixture = makePackagedFixture(t, { variant: 'full' });
  const fullCache = path.join(fullFixture.root, 'cache');
  const full = await installToolchain({
    from: fullFixture.archivePath,
    sdkPath: fullFixture.sdkOutDir,
    cacheRoot: fullCache,
    releaseMetadataPath: fullFixture.metadataPath,
    env: {},
  });
  assert.equal(full.variant, 'full');
  assert.deepEqual(full.capabilities, ['apk', 'aab']);
});

test('apk variant SDK payload requires only APK entries', async (t) => {
  const fixture = makePackagedFixture(t, { variant: 'apk' });
  const cacheRoot = path.join(fixture.root, 'cache');
  const result = await installToolchain({
    from: fixture.archivePath,
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'files', 'android.jar')));
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'tools', 'd8.jar')));
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'tools', 'apksigner.jar')));
  assert.equal(fs.existsSync(path.join(result.sdk.dir, 'tools', 'bundletool.jar')), false);
  assert.equal(fs.existsSync(path.join(result.sdk.dir, 'tools', 'dx.jar')), false);
  const record = JSON.parse(
    fs.readFileSync(path.join(result.toolchainDir, 'install.json'), 'utf8')
  );
  assert.equal(record.variant, 'apk');
  assert.equal(
    record.sdk.entries.some((entry) => /bundletool\.jar|dx\.jar/.test(entry.path)),
    false
  );
});

test('installToolchain rejects a checksum mismatch against release metadata without installing', async (t) => {
  const fixture = makePackagedFixture(t, { checksum: 'f'.repeat(64) });
  const cacheRoot = path.join(fixture.root, 'cache');
  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
    }),
    /SHA-256 mismatch/
  );
  assert.equal(fs.existsSync(path.join(cacheRoot, 'toolchain')), false);
});

test('installToolchain rejects archives with unsafe paths, extra files, or tampered contents', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  const manifest = fixture.report.manifest;
  const noEntryMetadata = path.join(fixture.root, 'release-no-entry.json');
  fs.writeFileSync(
    noEntryMetadata,
    JSON.stringify({ schema: 1, upstreamCommit: COMMIT, archives: { full: {} } })
  );
  const baseEntries = readZip(fs.readFileSync(fixture.archivePath))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));

  const unsafePath = path.join(fixture.root, 'unsafe.zip');
  fs.writeFileSync(unsafePath, makeRawZip([...baseEntries, { name: '../escape.txt', data: 'x' }]));
  await assert.rejects(
    installToolchain({
      from: unsafePath,
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: noEntryMetadata,
      env: {},
    }),
    /Unsafe ZIP entry name/
  );
  assert.equal(fs.existsSync(path.join(fixture.root, 'escape.txt')), false);
  assert.equal(fs.existsSync(path.join(cacheRoot, 'toolchain')), false);

  const extra = path.join(fixture.root, 'extra.zip');
  fs.writeFileSync(
    extra,
    createZip([...baseEntries, { name: 'unexpected.txt', data: 'extra' }])
  );
  await assert.rejects(
    installToolchain({
      from: extra,
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: noEntryMetadata,
      env: {},
    }),
    /files not listed in its manifest/
  );

  const tampered = path.join(fixture.root, 'tampered.zip');
  const tamperedEntries = baseEntries.map((entry) =>
    entry.name === 'run/lib/oss-lib.jar'
      ? { name: entry.name, data: Buffer.from('tampered') }
      : { name: entry.name, data: entry.data }
  );
  fs.writeFileSync(tampered, createZip(tamperedEntries));
  await assert.rejects(
    installToolchain({
      from: tampered,
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: noEntryMetadata,
      env: {},
    }),
    /failed manifest verification|chec?ksum mismatch/i
  );
});

test('installToolchain requires an SDK payload and never downloads it implicitly', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      cacheRoot,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
    }),
    /No Android SDK payload found[\s\S]*--sdk/
  );
  const targetDir = path.join(cacheRoot, 'toolchain', COMMIT, 'full', PLATFORM);
  assert.equal(fs.existsSync(targetDir), false);

  const incomplete = path.join(fixture.root, 'incomplete-sdk');
  fs.mkdirSync(path.join(incomplete, 'files'), { recursive: true });
  fs.writeFileSync(path.join(incomplete, 'files', 'android.jar'), 'only one file');
  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      sdkPath: incomplete,
      cacheRoot,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
    }),
    /missing:/i
  );
  assert.equal(fs.existsSync(targetDir), false);
});

test('interactive SDK license prompt shows the notice and defaults to No', { timeout: 15000 }, async () => {
  const notice = sdkLicenseNotice();
  assert.match(notice, /does not redistribute or mirror Android SDK binaries/);
  assert.match(notice, /Android SDK License Agreement/);
  assert.match(notice, /bundletool\.jar/);

  for (const [answer, expected] of [
    ['\n', false],
    ['n\n', false],
    ['y\n', true],
    ['yes\n', true],
    ['Y\n', true],
  ]) {
    const input = new PassThrough();
    const output = new PassThrough();
    let text = '';
    output.on('data', (chunk) => {
      text += chunk.toString();
    });
    const pending = promptSdkLicense({ input, output });
    input.end(answer);
    const accepted = await pending;
    assert.equal(accepted, expected, `answer ${JSON.stringify(answer)}`);
    assert.match(text, /Android SDK License notice:/);
    assert.match(text, /Accept Android SDK License\? \[y\/N\]/);
  }
});

test('interactive install prompts for license acceptance and only proceeds on an explicit yes', async (t) => {
  const fixture = makePackagedFixture(t);
  const declinedCache = path.join(fixture.root, 'cache-declined');
  let prompts = 0;
  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      cacheRoot: declinedCache,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
      interactive: true,
      sdkLicensePrompt: async () => {
        prompts += 1;
        return false;
      },
    }),
    /Android SDK License was not accepted/
  );
  assert.equal(prompts, 1);
  assert.equal(
    fs.existsSync(path.join(declinedCache, 'toolchain', COMMIT, 'full', PLATFORM)),
    false
  );

  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      cacheRoot: path.join(fixture.root, 'cache-noninteractive'),
      releaseMetadataPath: fixture.metadataPath,
      env: {},
      interactive: false,
    }),
    /No Android SDK payload found[\s\S]*--accept-android-sdk-license/
  );

  if (process.platform === 'win32') {
    return;
  }
  const fakeSdkmanager = path.join(fixture.root, 'fake-sdkmanager.js');
  fs.writeFileSync(
    fakeSdkmanager,
    [
      '#!/usr/bin/env node',
      "const fs = require('fs');",
      'fs.mkdirSync(process.env.ANDROID_SDK_ROOT, { recursive: true });',
      'fs.cpSync(process.env.AI2CLI_TEST_SDK_FIXTURE, process.env.ANDROID_SDK_ROOT, { recursive: true });',
      '',
    ].join('\n')
  );
  fs.chmodSync(fakeSdkmanager, 0o755);
  const acceptedCache = path.join(fixture.root, 'cache-accepted');
  const result = await installToolchain({
    from: fixture.archivePath,
    cacheRoot: acceptedCache,
    releaseMetadataPath: fixture.metadataPath,
    env: envWithoutAndroidSdk({ AI2CLI_TEST_SDK_FIXTURE: fixture.sdkOutDir }),
    interactive: true,
    sdkLicensePrompt: async () => true,
    sdkmanagerPath: fakeSdkmanager,
  });
  assert.equal(result.sdk.sourceType, 'directory');
  const record = JSON.parse(
    fs.readFileSync(path.join(result.toolchainDir, 'install.json'), 'utf8')
  );
  assert.equal(record.sdk.licenseAccepted, true);

  // The explicit flag is the non-interactive/CI path and must bypass the prompt.
  let flagPromptCalled = false;
  const flagCache = path.join(fixture.root, 'cache-flag');
  const flagResult = await installToolchain({
    from: fixture.archivePath,
    cacheRoot: flagCache,
    releaseMetadataPath: fixture.metadataPath,
    env: envWithoutAndroidSdk({ AI2CLI_TEST_SDK_FIXTURE: fixture.sdkOutDir }),
    interactive: true,
    acceptSdkLicense: true,
    sdkLicensePrompt: async () => {
      flagPromptCalled = true;
      return false;
    },
    sdkmanagerPath: fakeSdkmanager,
  });
  assert.equal(flagPromptCalled, false);
  assert.equal(flagResult.sdk.sourceType, 'directory');
});

test('failed reinstall leaves the previous install intact', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  const first = await installToolchain({
    from: fixture.archivePath,
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  const before = fs.readFileSync(path.join(first.toolchainDir, 'run', 'lib', 'BuildServer.jar'));
  const beforeRecord = fs.readFileSync(path.join(first.toolchainDir, 'install.json'), 'utf8');

  const incomplete = path.join(fixture.root, 'bad-sdk');
  fs.mkdirSync(incomplete, { recursive: true });
  await assert.rejects(
    installToolchain({
      from: fixture.archivePath,
      sdkPath: incomplete,
      cacheRoot,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
    })
  );
  const after = fs.readFileSync(path.join(first.toolchainDir, 'run', 'lib', 'BuildServer.jar'));
  assert.deepEqual(after, before);
  assert.equal(fs.readFileSync(path.join(first.toolchainDir, 'install.json'), 'utf8'), beforeRecord);
  const resolved = resolveToolchain({ cacheRoot, legacyDir: path.join(fixture.root, 'none'), env: {} });
  assert.equal(resolved.dir, first.toolchainDir);
});

test('installToolchain refuses to download when release metadata has no entry', async (t) => {
  const fixture = makePackagedFixture(t, { publish: false });
  const cacheRoot = path.join(fixture.root, 'cache');
  await assert.rejects(
    installToolchain({
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: fixture.metadataPath,
      env: {},
    }),
    /No published toolchain archive is configured/
  );
  assert.equal(fs.existsSync(path.join(cacheRoot, 'toolchain')), false);
});

test('installToolchain downloads and installs a published archive from metadata', async (t) => {
  const fixture = makePackagedFixture(t, { variant: 'apk' });
  const archive = fs.readFileSync(fixture.archivePath);
  const server = http.createServer((req, res) => {
    if (req.url === '/toolchain.zip') {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': archive.length });
      res.end(archive);
      return;
    }
    if (req.url === '/tampered.zip') {
      const tampered = Buffer.from('tampered');
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': tampered.length });
      res.end(tampered);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const archiveUrl = `http://127.0.0.1:${port}/toolchain.zip`;
  const metadataPath = path.join(fixture.root, 'online-release.json');
  fs.writeFileSync(
    metadataPath,
    JSON.stringify({
      schema: 1,
      upstreamCommit: COMMIT,
      archives: {
        apk: {
          [PLATFORM]: {
            url: archiveUrl,
            sha256: fixture.report.archiveSha256,
            bytes: fixture.report.archiveBytes,
          },
        },
        full: {},
      },
    })
  );
  const cacheRoot = path.join(fixture.root, 'online-cache');
  const result = await installToolchain({
    sdkPath: fixture.sdkOutDir,
    cacheRoot,
    releaseMetadataPath: metadataPath,
    env: {},
  });
  assert.equal(result.ok, true);
  assert.equal(result.variant, 'apk');
  assert.equal(result.archive.source, archiveUrl);
  assert.equal(result.archive.sha256, fixture.report.archiveSha256);
  assert.ok(fs.existsSync(path.join(result.toolchainDir, 'manifest.json')));

  const badMetadataPath = path.join(fixture.root, 'bad-online-release.json');
  fs.writeFileSync(
    badMetadataPath,
    JSON.stringify({
      schema: 1,
      upstreamCommit: COMMIT,
      archives: {
        apk: {
          [PLATFORM]: {
            url: `http://127.0.0.1:${port}/tampered.zip`,
            sha256: fixture.report.archiveSha256,
            bytes: fixture.report.archiveBytes,
          },
        },
        full: {},
      },
    })
  );
  const badCacheRoot = path.join(fixture.root, 'bad-online-cache');
  await assert.rejects(
    installToolchain({
      sdkPath: fixture.sdkOutDir,
      cacheRoot: badCacheRoot,
      releaseMetadataPath: badMetadataPath,
      env: {},
    }),
    /SHA-256 mismatch/
  );
  assert.equal(fs.existsSync(path.join(badCacheRoot, 'toolchain')), false);
});

test('SDK payload can be installed from an Android SDK root or a payload zip', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  const sdkRoot = path.join(fixture.root, 'android-sdk');
  const platformDir = path.join(sdkRoot, 'platforms', 'android-36');
  const buildToolsDir = path.join(sdkRoot, 'build-tools', '35.0.0');
  fs.mkdirSync(platformDir, { recursive: true });
  fs.mkdirSync(path.join(buildToolsDir, 'lib'), { recursive: true });
  fs.mkdirSync(path.join(buildToolsDir, 'lib64'), { recursive: true });
  fs.writeFileSync(path.join(platformDir, 'android.jar'), fixture.sdkFiles['files/android.jar']);
  fs.mkdirSync(path.join(platformDir, 'optional'), { recursive: true });
  fs.writeFileSync(
    path.join(platformDir, 'optional', 'org.apache.http.legacy.jar'),
    fixture.sdkFiles['tools/org.apache.http.legacy.jar']
  );
  for (const name of ['apksigner.jar', 'bundletool.jar', 'd8.jar', 'dx.jar']) {
    fs.writeFileSync(
      path.join(buildToolsDir, 'lib', name),
      fixture.sdkFiles[`tools/${name}`]
    );
  }
  if (HOST_TOOL_DIR) {
    fs.writeFileSync(path.join(buildToolsDir, 'aapt2'), fixture.sdkFiles[`tools/${HOST_TOOL_DIR}/aapt2`]);
    fs.writeFileSync(
      path.join(buildToolsDir, 'zipalign'),
      fixture.sdkFiles[`tools/${HOST_TOOL_DIR}/zipalign`]
    );
  }
  const result = await installToolchain({
    from: fixture.archivePath,
    sdkPath: sdkRoot,
    cacheRoot,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.equal(result.sdk.sourceType, 'android-sdk');
  assert.ok(fs.existsSync(path.join(result.sdk.dir, 'files', 'android.jar')));

  const cacheRoot2 = path.join(fixture.root, 'cache2');
  const sdkZip = path.join(fixture.root, 'sdk-payload.zip');
  fs.writeFileSync(
    sdkZip,
    createZip(
      Object.entries(fixture.sdkFiles).map(([name, data]) => ({ name, data }))
    )
  );
  const result2 = await installToolchain({
    from: fixture.archivePath,
    sdkPath: sdkZip,
    cacheRoot: cacheRoot2,
    releaseMetadataPath: fixture.metadataPath,
    env: {},
  });
  assert.equal(result2.sdk.sourceType, 'archive');
  assert.ok(fs.existsSync(path.join(result2.sdk.dir, 'files', 'android.jar')));
});

test('verifyToolchainArchive rejects SDK binaries or broken manifests', (t) => {
  const fixture = makePackagedFixture(t);
  const valid = fs.readFileSync(fixture.archivePath);
  const verified = verifyToolchainArchive(valid, { variant: 'full', platformId: PLATFORM });
  assert.equal(verified.manifest.variant, 'full');
  assert.equal(verified.manifest.licenseGate.passed, true);
  assert.throws(
    () => verifyToolchainArchive(valid, { variant: 'apk', platformId: PLATFORM }),
    /does not match requested variant/
  );
  assert.throws(
    () => verifyToolchainArchive(Buffer.from('not a zip'), { variant: 'full', platformId: PLATFORM }),
    /Invalid toolchain archive/
  );
  const baseEntries = readZip(valid)
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const withoutManifest = createZip(
    baseEntries.filter((entry) => entry.name !== 'manifest.json')
  );
  assert.throws(
    () => verifyToolchainArchive(withoutManifest, { variant: 'full', platformId: PLATFORM }),
    /manifest\.json is missing/
  );
});

test('toolchain archives reject traversal in manifest.upstreamCommit', async (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cache');
  const baseEntries = readZip(fs.readFileSync(fixture.archivePath))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const evilEntries = baseEntries.map((entry) => {
    if (entry.name !== 'manifest.json') {
      return entry;
    }
    const manifest = JSON.parse(entry.data.toString('utf8'));
    manifest.upstreamCommit = '../../victim';
    return { name: entry.name, data: Buffer.from(JSON.stringify(manifest, null, 2)) };
  });
  const evilArchive = createZip(evilEntries);
  assert.throws(
    () => verifyToolchainArchive(evilArchive, { variant: 'full', platformId: PLATFORM }),
    /upstreamCommit must be a 40-character hex commit hash/
  );

  // The install path must reject the archive before touching a directory outside the cache.
  const victimDir = path.resolve(cacheRoot, 'toolchain', '..', '..', 'victim', 'full', PLATFORM);
  fs.mkdirSync(victimDir, { recursive: true });
  fs.writeFileSync(path.join(victimDir, 'marker.txt'), 'keep');
  const evilPath = path.join(fixture.root, 'evil-commit.zip');
  fs.writeFileSync(evilPath, evilArchive);
  const noEntryMetadata = path.join(fixture.root, 'release-no-entry.json');
  fs.writeFileSync(
    noEntryMetadata,
    JSON.stringify({ schema: 1, upstreamCommit: COMMIT, archives: { full: {} } })
  );
  await assert.rejects(
    installToolchain({
      from: evilPath,
      sdkPath: fixture.sdkOutDir,
      cacheRoot,
      releaseMetadataPath: noEntryMetadata,
      env: {},
    }),
    /upstreamCommit must be a 40-character hex commit hash/
  );
  assert.equal(fs.readFileSync(path.join(victimDir, 'marker.txt'), 'utf8'), 'keep');
});

test('CLI toolchain install --from --sdk installs into --dir and doctor reports it', (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cli-cache');
  const install = runCli([
    'toolchain',
    'install',
    '--from',
    fixture.archivePath,
    '--sdk',
    fixture.sdkOutDir,
    '--dir',
    cacheRoot,
    '--release-metadata',
    fixture.metadataPath,
  ]);
  assert.equal(install.status, 0, install.stderr);
  assert.match(install.stdout, /Installed toolchain full/);
  assert.match(install.stdout, /capabilities: apk, aab/);

  const result = runDoctor({
    cacheRoot,
    env: envWithoutAndroidSdk({ XDG_CACHE_HOME: path.join(fixture.root, 'empty') }),
  });
  const toolchainLine = result.lines.find((line) => line.includes('buildserver toolchain'));
  assert.ok(toolchainLine, 'doctor must report the toolchain');
  assert.match(toolchainLine, /\[READY\] buildserver toolchain:/);
  assert.match(toolchainLine, /variant full/);
  assert.match(toolchainLine, /source user-cache/);
  assert.match(toolchainLine, /capabilities apk\+aab/);
  assert.match(toolchainLine, /SDK payload:/);
  // Node/vendor/core checks do not depend on the optional toolchain.
  assert.match(result.lines.join('\n'), /Result: OK/);
});

test('CLI toolchain install supports apk default, --variant, and --aab', (t) => {
  const apkFixture = makePackagedFixture(t, { variant: 'apk' });
  const apkCache = path.join(apkFixture.root, 'cli-apk-cache');
  const apkInstall = runCli([
    'toolchain',
    'install',
    '--from',
    apkFixture.archivePath,
    '--sdk',
    apkFixture.sdkOutDir,
    '--dir',
    apkCache,
    '--release-metadata',
    apkFixture.metadataPath,
  ]);
  assert.equal(apkInstall.status, 0, apkInstall.stderr);
  assert.match(apkInstall.stdout, /Installed toolchain apk/);
  assert.match(apkInstall.stdout, /capabilities: apk\b/);
  assert.equal(/capabilities: apk, aab/.test(apkInstall.stdout), false);
  assert.ok(
    fs.existsSync(path.join(apkCache, 'toolchain', COMMIT, 'apk', PLATFORM, 'manifest.json'))
  );

  const apkDoctor = runDoctor({
    cacheRoot: apkCache,
    env: envWithoutAndroidSdk({ XDG_CACHE_HOME: path.join(apkFixture.root, 'empty') }),
  });
  const apkLine = apkDoctor.lines.find((line) => line.includes('buildserver toolchain'));
  assert.match(apkLine, /variant apk/);
  assert.match(apkLine, /capabilities apk\b/);

  // --aab + conflicting --variant is rejected before reading any archive.
  const conflict = runCli([
    'toolchain',
    'install',
    '--from',
    apkFixture.archivePath,
    '--aab',
    '--variant',
    'apk',
    '--dir',
    apkCache,
  ]);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /--aab and --variant apk cannot be used together/);

  // A full-only archive cannot be installed as --aab from an apk archive.
  const wrongArchive = runCli([
    'toolchain',
    'install',
    '--from',
    apkFixture.archivePath,
    '--aab',
    '--sdk',
    apkFixture.sdkOutDir,
    '--dir',
    path.join(apkFixture.root, 'cli-wrong-cache'),
    '--release-metadata',
    apkFixture.metadataPath,
  ]);
  assert.notEqual(wrongArchive.status, 0);
  assert.match(wrongArchive.stderr, /does not match requested variant/);

  const fullFixture = makePackagedFixture(t, { variant: 'full' });
  const fullCache = path.join(fullFixture.root, 'cli-full-cache');
  const fullInstall = runCli([
    'toolchain',
    'install',
    '--from',
    fullFixture.archivePath,
    '--aab',
    '--sdk',
    fullFixture.sdkOutDir,
    '--dir',
    fullCache,
    '--release-metadata',
    fullFixture.metadataPath,
  ]);
  assert.equal(fullInstall.status, 0, fullInstall.stderr);
  assert.match(fullInstall.stdout, /Installed toolchain full/);
  assert.match(fullInstall.stdout, /capabilities: apk, aab/);

  const explicitVariantCache = path.join(fullFixture.root, 'cli-variant-full-cache');
  const explicitVariant = runCli([
    'toolchain',
    'install',
    '--from',
    fullFixture.archivePath,
    '--variant',
    'full',
    '--sdk',
    fullFixture.sdkOutDir,
    '--dir',
    explicitVariantCache,
    '--release-metadata',
    fullFixture.metadataPath,
  ]);
  assert.equal(explicitVariant.status, 0, explicitVariant.stderr);
  assert.match(explicitVariant.stdout, /Installed toolchain full/);
});

test('CLI toolchain install reports unsupported options and missing subcommand', () => {
  const missing = runCli(['toolchain']);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Unknown toolchain subcommand/);

  const badVariant = runCli(['toolchain', 'install', '--variant', 'nope']);
  assert.notEqual(badVariant.status, 0);
  assert.match(badVariant.stderr, /Unsupported toolchain variant/);
});

test('CLI toolchain install without --sdk keeps the non-TTY failure non-interactive', (t) => {
  const fixture = makePackagedFixture(t);
  const cacheRoot = path.join(fixture.root, 'cli-no-sdk-cache');
  const result = runCli([
    'toolchain',
    'install',
    '--from',
    fixture.archivePath,
    '--dir',
    cacheRoot,
    '--release-metadata',
    fixture.metadataPath,
  ]);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /No Android SDK payload found[\s\S]*--accept-android-sdk-license/
  );
  assert.equal(result.stdout.includes('Android SDK License notice'), false);
  assert.equal(result.stdout.includes('Accept Android SDK License?'), false);
  assert.equal(
    fs.existsSync(path.join(cacheRoot, 'toolchain', COMMIT, 'full', PLATFORM)),
    false
  );
});
