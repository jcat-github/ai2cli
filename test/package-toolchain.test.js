'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const { createZip, readZip } = require('../src/zip');
const {
  packageToolchain,
  parseArgs,
  stripBuildServerJar,
  readJarLicenseEntries,
} = require('../scripts/package-toolchain');
const { recordToolchainRelease } = require('../scripts/record-toolchain-release');
const {
  renderToolchainReleaseNotes,
  renderToolchainReleaseTitle,
} = require('../scripts/render-toolchain-release-notes');

const REPO_ROOT = path.resolve(__dirname, '..');
const LICENSE_ROOT = path.join(REPO_ROOT, 'scripts', 'toolchain-licenses');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makeTemp(prefix = 'ai2cli-package-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeJar(entries) {
  return createZip(
    entries.map((entry) => ({
      name: entry.name,
      data: Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data),
    }))
  );
}

function makeFixtureSource(options = {}) {
  const root = makeTemp();
  const libDir = path.join(root, 'run', 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  fs.mkdirSync(path.join(root, 'licenses'), { recursive: true });

  const buildServerEntries = [
    { name: 'com/google/appinventor/buildserver/Main.class', data: 'fake-main-class' },
    { name: 'files/AndroidRuntime.jar', data: makeJar([{ name: 'AndroidRuntime.class', data: 'runtime' }]) },
    { name: 'files/android.jar', data: Buffer.from('FAKE-ANDROID-SDK') },
    { name: 'tools/d8.jar', data: Buffer.from('FAKE-D8') },
    { name: 'tools/apksigner.jar', data: Buffer.from('FAKE-APKSIGNER') },
    { name: 'tools/bundletool.jar', data: Buffer.from('FAKE-BUNDLETOOL') },
    { name: 'tools/dx.jar', data: Buffer.from('FAKE-DX') },
    { name: 'tools/org.apache.http.legacy.jar', data: Buffer.from('FAKE-HTTP-LEGACY') },
    { name: 'tools/linux/aapt2', data: Buffer.from('FAKE-AAPT2') },
    { name: 'tools/linux/lib64/libc++.so', data: Buffer.from('FAKE-LIBCXX') },
    ...(options.extraBuildServerEntries || []),
  ];
  const originalBuildServer = makeJar(buildServerEntries);
  fs.writeFileSync(path.join(libDir, 'BuildServer.jar'), originalBuildServer);

  fs.writeFileSync(
    path.join(libDir, 'oss-lib.jar'),
    makeJar([
      { name: 'META-INF/LICENSE.txt', data: 'embedded license text' },
      { name: 'META-INF/NOTICE.txt', data: 'embedded notice text' },
      { name: 'Oss.class', data: 'oss-class' },
    ])
  );
  fs.writeFileSync(
    path.join(libDir, 'plain-lib.jar'),
    makeJar([{ name: 'Plain.class', data: 'plain-class' }])
  );
  if (options.extraJar) {
    fs.writeFileSync(path.join(libDir, options.extraJar.name), options.extraJar.data);
  }
  for (const extra of options.extraJars || []) {
    fs.writeFileSync(path.join(libDir, extra.name), extra.data);
  }

  fs.copyFileSync(path.join(REPO_ROOT, 'LICENSE'), path.join(root, 'licenses', 'appinventor-LICENSE.txt'));
  fs.writeFileSync(
    path.join(root, 'manifest.json'),
    JSON.stringify(
      {
        schema: 1,
        upstreamRepo: 'https://github.com/mit-cml/appinventor-sources.git',
        upstreamCommit: '7109052d8fd0dac78c54d3bf711e00d787ea04ce',
        platform: 'linux',
        arch: 'x64',
      },
      null,
      2
    ) + '\n'
  );

  const catalogPath = path.join(root, 'catalog.json');
  fs.writeFileSync(
    catalogPath,
    JSON.stringify(
      {
        schema: 1,
        jars: {
          'BuildServer.jar': { spdx: 'Apache-2.0', licenseText: 'Apache-2.0.txt' },
          'oss-lib.jar': { spdx: 'Apache-2.0', licenseText: null },
          'plain-lib.jar': { spdx: 'MIT', licenseText: 'MIT.txt' },
        },
      },
      null,
      2
    ) + '\n'
  );

  return {
    root,
    libDir,
    originalBuildServer,
    catalogPath,
    outPath: path.join(root, 'out', 'toolchain.zip'),
    sdkOutDir: path.join(root, 'sdk-overlay'),
  };
}

test('package-toolchain parseArgs validates options', () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.variant, 'full');
  assert.match(defaults.sourceDir, /\.toolchain[\\/]buildserver$/);

  const parsed = parseArgs([
    '--source',
    '/tmp/source',
    '--out',
    '/tmp/out.zip',
    '--sdk-out',
    '/tmp/sdk',
    '--platform',
    'linux-x64',
    '--upstream-commit',
    'abc123',
  ]);
  assert.equal(parsed.sourceDir, '/tmp/source');
  assert.equal(parsed.outPath, '/tmp/out.zip');
  assert.equal(parsed.sdkOutDir, '/tmp/sdk');
  assert.equal(parsed.platform, 'linux-x64');
  assert.equal(parsed.upstreamCommit, 'abc123');
  assert.equal(parseArgs(['--variant', 'apk']).variant, 'apk');
  assert.equal(parseArgs(['--variant', 'full']).variant, 'full');
  assert.throws(() => parseArgs(['--variant', 'nope']), /Unsupported variant/);
  assert.throws(() => parseArgs(['--out']), /requires a value/);
});

test('record-toolchain-release records release URLs, sizes, and checksums', (t) => {
  const root = makeTemp('ai2cli-record-test-');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const metadataPath = path.join(root, 'toolchain-release.json');
  fs.writeFileSync(
    metadataPath,
    JSON.stringify({
      schema: 1,
      upstreamCommit: '0'.repeat(40),
      archives: { apk: {}, full: {} },
    })
  );
  const upstreamCommit = '7109052d8fd0dac78c54d3bf711e00d787ea04ce';
  const archiveName = 'ai2cli-toolchain-apk-linux-x64.zip';
  const archive = createZip([
    {
      name: 'manifest.json',
      data: JSON.stringify({
        schema: 2,
        variant: 'apk',
        platform: 'linux-x64',
        upstreamCommit,
      }),
    },
  ]);
  fs.writeFileSync(path.join(distDir, archiveName), archive);
  const shaFile = path.join(distDir, `${archiveName}.sha256`);
  fs.writeFileSync(shaFile, `${sha256(archive)}  ${archiveName}\n`);

  const result = recordToolchainRelease({
    distDir,
    metadataPath,
    tag: 'toolchain-test',
    repo: 'owner/repo',
  });
  assert.equal(result.changed, true);
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert.equal(metadata.upstreamCommit, upstreamCommit);
  assert.deepEqual(metadata.archives.apk['linux-x64'], {
    url: `https://github.com/owner/repo/releases/download/toolchain-test/${archiveName}`,
    sha256: sha256(archive),
    bytes: archive.length,
  });

  // A stale .sha256 file must fail rather than record a mismatched checksum.
  fs.writeFileSync(shaFile, `${'0'.repeat(64)}  ${archiveName}\n`);
  assert.throws(
    () =>
      recordToolchainRelease({
        distDir,
        metadataPath,
        tag: 'toolchain-test',
        repo: 'owner/repo',
      }),
    /does not match/
  );
  assert.throws(
    () =>
      recordToolchainRelease({
        distDir,
        metadataPath,
        tag: 'bad tag',
        repo: 'owner/repo',
      }),
    /Invalid release tag/
  );
});

test('render-toolchain-release-notes includes version, built commit, and upstream source', (t) => {
  const root = makeTemp('ai2cli-notes-test-');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const upstreamCommit = '7109052d8fd0dac78c54d3bf711e00d787ea04ce';
  const archive = createZip([
    {
      name: 'manifest.json',
      data: JSON.stringify({
        schema: 2,
        variant: 'apk',
        platform: 'linux-x64',
        capabilities: ['apk'],
        upstreamRepo: 'https://github.com/mit-cml/appinventor-sources.git',
        upstreamCommit,
      }),
    },
  ]);
  fs.writeFileSync(path.join(distDir, 'ai2cli-toolchain-apk-linux-x64.zip'), archive);

  const notes = renderToolchainReleaseNotes({
    distDir,
    tag: 'toolchain-test',
    repo: 'owner/repo',
    sha: 'abcdef1234567890abcdef1234567890abcdef12',
  });
  const title = renderToolchainReleaseTitle({
    distDir,
    tag: 'toolchain-test',
    repo: 'owner/repo',
    sha: 'abcdef1234567890abcdef1234567890abcdef12',
  });
  assert.match(title, /^ai2cli 0\.1\.0 toolchain archives — toolchain-test/);
  assert.match(title, /upstream 7109052d8fd0/);
  assert.doesNotMatch(title, /\n/);
  assert.match(notes, /ai2cli version:/);
  assert.match(notes, /Built from:.*owner\/repo@abcdef123456/);
  assert.match(notes, /Upstream source:.*mit-cml\/appinventor-sources@7109052d8fd0/);
  assert.match(notes, /Upstream commit:.*7109052d8fd0dac78c54d3bf711e00d787ea04ce/);
  assert.match(notes, /Variant|variant `apk`/);
  assert.doesNotMatch(notes, /^# /);
});

test('stripBuildServerJar removes SDK resources and preserves runtime files', () => {
  const source = makeFixtureSource();
  const stripped = stripBuildServerJar(source.originalBuildServer);
  const names = readZip(stripped.buffer).map((entry) => entry.name);
  assert.ok(names.includes('com/google/appinventor/buildserver/Main.class'));
  assert.ok(names.includes('files/AndroidRuntime.jar'));
  assert.equal(names.includes('files/android.jar'), false);
  assert.equal(names.some((name) => name.startsWith('tools/')), false);
  assert.deepEqual(stripped.removedNames.slice().sort(), [
    'files/android.jar',
    'tools/apksigner.jar',
    'tools/bundletool.jar',
    'tools/d8.jar',
    'tools/dx.jar',
    'tools/linux/aapt2',
    'tools/linux/lib64/libc++.so',
    'tools/org.apache.http.legacy.jar',
  ]);
});

test('packageToolchain writes OSS archive, manifest, SBOM, and external SDK overlay', () => {
  const source = makeFixtureSource();
  const report = packageToolchain({
    sourceDir: source.root,
    outPath: source.outPath,
    sdkOutDir: source.sdkOutDir,
    catalogPath: source.catalogPath,
    licenseRoot: LICENSE_ROOT,
    variant: 'full',
  });
  assert.equal(report.ok, true);
  assert.equal(report.manifest.variant, 'full');
  assert.equal(report.manifest.platform, 'linux-x64');
  assert.deepEqual(report.manifest.capabilities, ['apk', 'aab']);
  assert.equal(report.manifest.upstreamCommit, '7109052d8fd0dac78c54d3bf711e00d787ea04ce');
  assert.equal(report.manifest.sourceBuildServerSha256, sha256(source.originalBuildServer));
  assert.equal(report.manifest.buildServer.sourceSha256, sha256(source.originalBuildServer));
  assert.equal(report.manifest.buildServer.removedEntries.includes('files/android.jar'), true);
  assert.equal(report.manifest.sdkPayload.required, true);
  assert.equal(report.manifest.sdkPayload.redistributed, false);
  assert.ok(
    report.manifest.sdkPayload.entries.some(
      (entry) => entry.path === 'files/android.jar' && /^[0-9a-f]{64}$/.test(entry.sha256)
    )
  );
  assert.equal(report.manifest.licenseGate.passed, true);
  assert.equal(report.manifest.licenseGate.jarCount, 3);
  assert.equal(report.manifest.licenseGate.sbom, 'licenses/SBOM.json');
  assert.equal(report.manifest.jars.length, 3);

  const archive = readZip(fs.readFileSync(source.outPath));
  const names = archive.map((entry) => entry.name);
  const fileNames = archive.filter((entry) => !entry.isDirectory).map((entry) => entry.name);
  assert.ok(fileNames.includes('run/lib/BuildServer.jar'));
  assert.ok(fileNames.includes('run/lib/oss-lib.jar'));
  assert.ok(fileNames.includes('run/lib/plain-lib.jar'));
  assert.ok(fileNames.includes('licenses/appinventor-LICENSE.txt'));
  assert.ok(fileNames.includes('licenses/SBOM.json'));
  assert.ok(fileNames.includes('licenses/README.md'));
  assert.ok(fileNames.includes('manifest.json'));
  assert.equal(fileNames.some((name) => name.startsWith('tools/')), false);
  assert.equal(fileNames.some((name) => /(^|\/)(android\.jar|d8\.jar|apksigner\.jar|bundletool\.jar|dx\.jar|aapt2?|zipalign)$/i.test(name)), false);
  assert.equal(fileNames.some((name) => name.startsWith('licenses/jars/oss-lib.jar/embedded/')), true);
  assert.equal(fileNames.some((name) => name.startsWith('licenses/jars/plain-lib.jar/catalog/')), true);
  assert.equal(fileNames.some((name) => name.startsWith('licenses/sdk/')), true);

  const archiveManifest = JSON.parse(
    archive.find((entry) => entry.name === 'manifest.json').data.toString('utf8')
  );
  assert.equal(archiveManifest.files.length, fileNames.length - 1);
  for (const record of archiveManifest.files) {
    const entry = archive.find((item) => item.name === record.path);
    assert.ok(entry, `manifest file record missing from archive: ${record.path}`);
    assert.equal(record.bytes, entry.data.length);
    assert.equal(record.sha256, sha256(entry.data));
  }

  const sbom = JSON.parse(
    archive.find((entry) => entry.name === 'licenses/SBOM.json').data.toString('utf8')
  );
  assert.equal(sbom.jars.length, 3);
  assert.deepEqual(
    sbom.jars.map((jar) => jar.name),
    ['BuildServer.jar', 'oss-lib.jar', 'plain-lib.jar']
  );

  const repackedJar = archive.find((entry) => entry.name === 'run/lib/BuildServer.jar');
  const repackedNames = readZip(repackedJar.data).map((entry) => entry.name);
  assert.equal(repackedNames.includes('files/android.jar'), false);
  assert.equal(repackedNames.some((name) => name.startsWith('tools/')), false);
  assert.equal(repackedNames.includes('files/AndroidRuntime.jar'), true);

  const sdkFiles = fs
    .readdirSync(source.sdkOutDir, { recursive: true })
    .map((entry) => String(entry).replace(/\\/g, '/'))
    .filter((entry) => fs.statSync(path.join(source.sdkOutDir, entry)).isFile())
    .sort();
  assert.ok(sdkFiles.includes('files/android.jar'));
  assert.ok(sdkFiles.includes('tools/d8.jar'));
  assert.ok(sdkFiles.includes('tools/apksigner.jar'));
  assert.ok(sdkFiles.includes('tools/bundletool.jar'));
  assert.ok(sdkFiles.includes('tools/dx.jar'));
  assert.ok(sdkFiles.includes('tools/org.apache.http.legacy.jar'));
  assert.ok(sdkFiles.includes('tools/linux/aapt2'));
  assert.ok(sdkFiles.includes('tools/linux/lib64/libc++.so'));
  assert.equal(sdkFiles.includes('files/AndroidRuntime.jar'), false);
  assert.equal(sdkFiles.includes('tools/android.jar'), false);

  const record = report.manifest.files.find((entry) => entry.path === 'run/lib/BuildServer.jar');
  assert.equal(record.sha256, sha256(repackedJar.data));
  assert.ok(names.includes('manifest.json'));
});

test('packageToolchain apk variant keeps only APK SDK entries and records source/removed hashes', () => {
  const source = makeFixtureSource({
    extraBuildServerEntries: [
      { name: 'tools/mac/aapt2', data: Buffer.from('FAKE-MAC-AAPT2') },
      { name: 'tools/windows/zipalign', data: Buffer.from('FAKE-WIN-ZIPALIGN') },
    ],
  });
  const fullReport = packageToolchain({
    sourceDir: source.root,
    outPath: path.join(source.root, 'full.zip'),
    sdkOutDir: path.join(source.root, 'full-sdk'),
    catalogPath: source.catalogPath,
    licenseRoot: LICENSE_ROOT,
    variant: 'full',
    platform: 'linux-x64',
  });
  const report = packageToolchain({
    sourceDir: source.root,
    outPath: path.join(source.root, 'apk.zip'),
    sdkOutDir: source.sdkOutDir,
    catalogPath: source.catalogPath,
    licenseRoot: LICENSE_ROOT,
    variant: 'apk',
    platform: 'linux-x64',
  });
  assert.equal(report.ok, true);
  assert.equal(report.manifest.variant, 'apk');
  assert.deepEqual(report.manifest.capabilities, ['apk']);
  assert.equal(report.manifest.licenseGate.passed, true);

  // BuildServer.jar is one common artifact across variants.
  assert.equal(report.manifest.buildServer.sha256, fullReport.manifest.buildServer.sha256);
  assert.equal(report.manifest.sourceBuildServerSha256, fullReport.manifest.sourceBuildServerSha256);

  const sourcePaths = report.manifest.sdkPayload.sourceEntries.map((entry) => entry.path).sort();
  assert.deepEqual(sourcePaths, [
    'files/android.jar',
    'tools/apksigner.jar',
    'tools/bundletool.jar',
    'tools/d8.jar',
    'tools/dx.jar',
    'tools/linux/aapt2',
    'tools/linux/lib64/libc++.so',
    'tools/mac/aapt2',
    'tools/org.apache.http.legacy.jar',
    'tools/windows/zipalign',
  ]);
  for (const entry of report.manifest.sdkPayload.sourceEntries) {
    assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    assert.equal(
      report.manifest.sdkPayload.entries.some((kept) => kept.path === entry.path) ||
        report.manifest.sdkPayload.removedEntries.some((removed) => removed.path === entry.path),
      true,
      `source entry must be either kept or recorded as removed: ${entry.path}`
    );
  }
  assert.deepEqual(
    report.manifest.sdkPayload.entries.map((entry) => entry.path).sort(),
    [
      'files/android.jar',
      'tools/apksigner.jar',
      'tools/d8.jar',
      'tools/linux/aapt2',
      'tools/linux/lib64/libc++.so',
      'tools/org.apache.http.legacy.jar',
    ]
  );
  const removed = report.manifest.sdkPayload.removedEntries;
  assert.deepEqual(
    removed.map((entry) => entry.path).sort(),
    [
      'tools/bundletool.jar',
      'tools/dx.jar',
      'tools/mac/aapt2',
      'tools/windows/zipalign',
    ]
  );
  const reasons = Object.fromEntries(removed.map((entry) => [entry.path, entry.reason]));
  assert.equal(reasons['tools/bundletool.jar'], 'aab-only');
  assert.equal(reasons['tools/dx.jar'], 'legacy-dx-unused');
  assert.equal(reasons['tools/mac/aapt2'], 'non-host-platform');
  assert.equal(reasons['tools/windows/zipalign'], 'non-host-platform');
  assert.equal(
    report.manifest.sdkPayload.removedBytes,
    removed.reduce((total, entry) => total + entry.bytes, 0)
  );
  assert.equal(fullReport.manifest.sdkPayload.removedEntries.length, 0);
  assert.equal(
    fullReport.manifest.sdkPayload.entries.length,
    fullReport.manifest.sdkPayload.sourceEntries.length
  );

  const sdkFiles = fs
    .readdirSync(source.sdkOutDir, { recursive: true })
    .map((entry) => String(entry).replace(/\\/g, '/'))
    .filter((entry) => fs.statSync(path.join(source.sdkOutDir, entry)).isFile())
    .sort();
  assert.deepEqual(sdkFiles, [
    'files/android.jar',
    'tools/apksigner.jar',
    'tools/d8.jar',
    'tools/linux/aapt2',
    'tools/linux/lib64/libc++.so',
    'tools/org.apache.http.legacy.jar',
  ]);

  const archive = readZip(fs.readFileSync(path.join(source.root, 'apk.zip')));
  const fileNames = archive.filter((entry) => !entry.isDirectory).map((entry) => entry.name);
  assert.equal(
    fileNames
      .filter((name) => name.startsWith('run/lib/'))
      .some((name) => /(bundletool|dx\.jar|mac\/aapt2|windows\/zipalign)/.test(name)),
    false
  );
  const manifest = JSON.parse(
    archive.find((entry) => entry.name === 'manifest.json').data.toString('utf8')
  );
  assert.equal(manifest.capabilities.length, 1);
  assert.equal(manifest.capabilities[0], 'apk');
});

test('packageToolchain apk variant rejects unsupported hosts', () => {
  const source = makeFixtureSource();
  assert.throws(
    () =>
      packageToolchain({
        sourceDir: source.root,
        outPath: path.join(source.root, 'apk-arm.zip'),
        catalogPath: source.catalogPath,
        licenseRoot: LICENSE_ROOT,
        variant: 'apk',
        platform: 'linux-arm64',
      }),
    /apk variant is not supported for platform linux-arm64[\s\S]*full variant/i
  );
  assert.equal(fs.existsSync(path.join(source.root, 'apk-arm.zip')), false);
});

test('packageToolchain excludes proven-unused CLI JARs and records their hashes', () => {
  const mailJar = makeJar([{ name: 'javax/mail/Session.class', data: 'unused-mail' }]);
  const grizzlyJar = makeJar([{ name: 'org/glassfish/grizzly/Server.class', data: 'unused-grizzly' }]);
  const source = makeFixtureSource({
    extraJars: [
      { name: 'mail-1.4.jar', data: mailJar },
      { name: 'grizzly-http-2.4.4.jar', data: grizzlyJar },
    ],
  });
  const report = packageToolchain({
    sourceDir: source.root,
    outPath: source.outPath,
    sdkOutDir: source.sdkOutDir,
    catalogPath: source.catalogPath,
    licenseRoot: LICENSE_ROOT,
    variant: 'full',
    platform: 'linux-x64',
  });
  assert.deepEqual(
    report.manifest.excludedJars.map((entry) => entry.name).sort(),
    ['grizzly-http-2.4.4.jar', 'mail-1.4.jar']
  );
  const mailRecord = report.manifest.excludedJars.find((entry) => entry.name === 'mail-1.4.jar');
  assert.equal(mailRecord.bytes, mailJar.length);
  assert.equal(mailRecord.sha256, sha256(mailJar));
  assert.match(mailRecord.reason, /not-loaded-by-cli/);
  assert.equal(report.manifest.jars.includes('mail-1.4.jar'), false);
  assert.equal(report.manifest.jars.includes('grizzly-http-2.4.4.jar'), false);
  assert.equal(report.manifest.licenseGate.jarCount, 3);
  assert.equal(report.sbom.jars.length, 3);

  const archive = readZip(fs.readFileSync(source.outPath));
  const fileNames = archive.filter((entry) => !entry.isDirectory).map((entry) => entry.name);
  assert.equal(fileNames.includes('run/lib/mail-1.4.jar'), false);
  assert.equal(fileNames.includes('run/lib/grizzly-http-2.4.4.jar'), false);
  assert.equal(fileNames.includes('run/lib/oss-lib.jar'), true);
});

test('packageToolchain fails when an included JAR lacks license/notice coverage', () => {
  const source = makeFixtureSource({
    extraJar: {
      name: 'mystery-1.0.jar',
      data: makeJar([{ name: 'Mystery.class', data: 'mystery' }]),
    },
  });
  assert.throws(
    () =>
      packageToolchain({
        sourceDir: source.root,
        outPath: source.outPath,
        catalogPath: source.catalogPath,
        licenseRoot: LICENSE_ROOT,
      }),
    /Missing license\/notice coverage/
  );
  assert.equal(fs.existsSync(source.outPath), false);
});

test('packageToolchain fails when catalog license text is missing', () => {
  const source = makeFixtureSource();
  const catalog = JSON.parse(fs.readFileSync(source.catalogPath, 'utf8'));
  catalog.jars['plain-lib.jar'].licenseText = 'DOES-NOT-EXIST.txt';
  fs.writeFileSync(source.catalogPath, JSON.stringify(catalog, null, 2));
  assert.throws(
    () =>
      packageToolchain({
        sourceDir: source.root,
        outPath: source.outPath,
        catalogPath: source.catalogPath,
        licenseRoot: LICENSE_ROOT,
      }),
    /Missing license text for plain-lib\.jar/
  );
  assert.equal(fs.existsSync(source.outPath), false);
});

test('packageToolchain fails when an SDK binary leaks into the archive', () => {
  const source = makeFixtureSource();
  fs.writeFileSync(
    path.join(source.libDir, 'leaky-lib.jar'),
    makeJar([
      { name: 'META-INF/LICENSE.txt', data: 'license' },
      { name: 'files/android.jar', data: Buffer.from('LEAKED-ANDROID-JAR') },
    ])
  );
  assert.throws(
    () =>
      packageToolchain({
        sourceDir: source.root,
        outPath: source.outPath,
        catalogPath: source.catalogPath,
        licenseRoot: LICENSE_ROOT,
      }),
    /Android SDK binary detected in OSS toolchain archive/
  );
  assert.equal(fs.existsSync(source.outPath), false);
});

test('packageToolchain rejects an omitted JAR named after an SDK binary', () => {
  const source = makeFixtureSource({
    extraJar: {
      name: 'android.jar',
      data: makeJar([{ name: 'android/App.class', data: 'fake' }]),
    },
  });
  assert.throws(
    () =>
      packageToolchain({
        sourceDir: source.root,
        outPath: source.outPath,
        catalogPath: source.catalogPath,
        licenseRoot: LICENSE_ROOT,
      }),
    /Android SDK binary detected in OSS toolchain archive/
  );
  assert.equal(fs.existsSync(source.outPath), false);
});

test('readJarLicenseEntries ignores license classes and keeps notice files', () => {
  const jar = makeJar([
    { name: 'org/example/LICENSE.class', data: 'class' },
    { name: 'META-INF/LICENSE.txt', data: 'license' },
    { name: 'META-INF/NOTICE.md', data: 'notice' },
    { name: 'about.html', data: 'about' },
  ]);
  const entries = readJarLicenseEntries(jar, 'fixture.jar');
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    ['META-INF/LICENSE.txt', 'META-INF/NOTICE.md', 'about.html']
  );
});
