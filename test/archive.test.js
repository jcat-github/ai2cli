'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createZip, readZip, crc32 } = require('../src/zip');
const { validateProject } = require('../src/validate');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');
const SCREEN_DIR = path.join('src', 'com', 'example', 'clock');

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function tempDir(t, prefix = 'ai2cli-archive-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function snapshotFiles(root) {
  const result = [];
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        result.push({
          path: path.relative(root, full).split(path.sep).join('/'),
          data: fs.readFileSync(full).toString('base64'),
        });
      }
    }
  }
  walk(root);
  return result;
}

function copySampleProject(t, dir) {
  fs.cpSync(SAMPLE, dir, { recursive: true });
  fs.rmSync(path.join(dir, SCREEN_DIR, 'Screen1.yail'), { force: true });
  return dir;
}

function buildMultiScreenProject(t, dir) {
  copySampleProject(t, dir);
  const screen2 = {
    YaVersion: '76',
    Source: 'Form',
    Properties: {
      $Name: 'Screen2',
      $Type: 'Form',
      $Version: '10',
      Uuid: '0',
      Title: 'Second Screen',
      BackgroundImage: 'images/bg.png',
    },
  };
  fs.writeFileSync(
    path.join(dir, SCREEN_DIR, 'Screen2.scm'),
    '#|\n$JSON\n' + JSON.stringify(screen2) + '\n|#'
  );
  fs.writeFileSync(path.join(dir, SCREEN_DIR, 'Screen2.bky'), '<xml></xml>');
  const assets = {
    'images/bg.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
    'notes.txt': Buffer.from('hello asset\n', 'utf8'),
    'external_comps/com.example.ext/thing.aix': Buffer.from('dummy-aix', 'utf8'),
  };
  for (const [name, data] of Object.entries(assets)) {
    const full = path.join(dir, 'assets', ...name.split('/'));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
  }
  return { dir, assets };
}

function readAiaEntries(aiaPath) {
  const map = new Map();
  for (const entry of readZip(fs.readFileSync(aiaPath))) {
    if (!entry.isDirectory) {
      map.set(entry.name, entry.data);
    }
  }
  return map;
}

function sampleProjectEntries() {
  return [
    {
      name: 'youngandroidproject/project.properties',
      data: fs.readFileSync(path.join(SAMPLE, 'youngandroidproject', 'project.properties')),
    },
    {
      name: 'src/com/example/clock/Screen1.scm',
      data: fs.readFileSync(path.join(SAMPLE, SCREEN_DIR, 'Screen1.scm')),
    },
    {
      name: 'src/com/example/clock/Screen1.bky',
      data: fs.readFileSync(path.join(SAMPLE, SCREEN_DIR, 'Screen1.bky')),
    },
  ];
}

// Independent raw ZIP construction for malicious/structural test archives.
// Uses store (method 0) and a configurable Unix mode; entries are written in
// the given order without validating names, so tests can exercise the importer.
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

test('ZIP core: CRC check vector, deterministic writer, safe names, round-trip', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);

  const a = createZip([
    { name: 'b.txt', data: 'second' },
    { name: 'a/one.txt', data: 'first' },
    { name: 'empty.bin', data: Buffer.alloc(0) },
  ]);
  const b = createZip([
    { name: 'a/one.txt', data: Buffer.from('first') },
    { name: 'empty.bin', data: Buffer.alloc(0) },
    { name: 'b.txt', data: 'second' },
  ]);
  assert.deepEqual(a, b, 'same entries in different orders must produce identical bytes');

  const parsed = readZip(a);
  assert.deepEqual(
    parsed.map((entry) => entry.name),
    ['a/one.txt', 'b.txt', 'empty.bin']
  );
  assert.equal(parsed[0].data.toString('utf8'), 'first');
  assert.equal(parsed[1].data.toString('utf8'), 'second');
  assert.equal(parsed[2].data.length, 0);

  assert.throws(() => createZip([{ name: '../evil', data: '' }]), /Unsafe ZIP entry name/);
  assert.throws(() => createZip([{ name: '/abs', data: '' }]), /Unsafe ZIP entry name/);
  assert.throws(() => createZip([{ name: 'a\\b', data: '' }]), /Unsafe ZIP entry name/);
  assert.throws(
    () =>
      createZip([
        { name: 'same.txt', data: '1' },
        { name: 'same.txt', data: '2' },
      ]),
    /Duplicate ZIP entry name/
  );

  const tampered = Buffer.from(a);
  const lastLocalData = tampered.indexOf(Buffer.from('first')) + 1;
  tampered[lastLocalData] ^= 0xff;
  assert.throws(() => readZip(tampered), /CRC mismatch/);
});

test('ZIP names reject platform collisions and unsafe platform names', () => {
  // Legitimate archive names (JAR metadata, license/SBOM files, dotfiles) stay accepted.
  const legitimate = createZip([
    { name: 'META-INF/MANIFEST.MF', data: 'manifest' },
    { name: 'licenses/SBOM.json', data: '{}' },
    { name: '.hidden', data: 'hidden' },
    { name: 'assets/console.txt', data: 'console' },
    { name: 'src/Screen1.scm', data: 'screen' },
  ]);
  assert.deepEqual(
    readZip(legitimate).map((entry) => entry.name),
    [
      '.hidden',
      'META-INF/MANIFEST.MF',
      'assets/console.txt',
      'licenses/SBOM.json',
      'src/Screen1.scm',
    ]
  );

  // Case-folded and NFC/NFD-colliding names cannot both exist on macOS/Windows.
  assert.throws(
    () =>
      createZip([
        { name: 'src/Screen1.scm', data: 'a' },
        { name: 'src/SCREEN1.SCM', data: 'b' },
      ]),
    /Duplicate ZIP entry name: src\/SCREEN1\.SCM \(collides with src\/Screen1\.scm\)/
  );
  assert.throws(
    () =>
      createZip([
        { name: 'assets/caf\u00e9.txt', data: 'a' },
        { name: 'assets/cafe\u0301.txt', data: 'b' },
      ]),
    /Duplicate ZIP entry name.*collides with/
  );
  assert.throws(
    () => readZip(makeRawZip([
      { name: 'src/Screen1.scm', data: 'a' },
      { name: 'src/SCREEN1.SCM', data: 'b' },
    ])),
    /Invalid ZIP archive: duplicate entry name.*collides with/
  );
  assert.throws(
    () => readZip(makeRawZip([
      { name: 'assets/caf\u00e9.txt', data: 'a' },
      { name: 'assets/cafe\u0301.txt', data: 'b' },
    ])),
    /Invalid ZIP archive: duplicate entry name.*collides with/
  );

  const unsafeNames = [
    'src/colon:name.scm',
    'assets/control\u0001.txt',
    'assets/trailing-dot.',
    'assets/trailing-space ',
    'assets/CON',
    'assets/nul.txt',
    'assets/COM1.log',
    'tools/LPT9',
    'assets/dir/CON.txt',
  ];
  for (const name of unsafeNames) {
    assert.throws(
      () => createZip([{ name, data: '' }]),
      /Unsafe ZIP entry name/,
      `createZip must reject ${JSON.stringify(name)}`
    );
    assert.throws(
      () => readZip(makeRawZip([{ name, data: '' }])),
      /Unsafe ZIP entry name/,
      `readZip must reject ${JSON.stringify(name)}`
    );
  }
});

test('ZIP reader bounds per-entry, aggregate, and actual inflated sizes', () => {
  const zip = createZip([{ name: 'zeros.bin', data: Buffer.alloc(4096) }]);
  assert.equal(readZip(zip).length, 1);
  assert.throws(
    () => readZip(zip, { maxEntryUncompressedBytes: 1024 }),
    /exceeds the maximum uncompressed size/
  );

  const two = createZip([
    { name: 'a.bin', data: Buffer.alloc(600) },
    { name: 'b.bin', data: Buffer.alloc(600) },
  ]);
  assert.throws(
    () => readZip(two, { maxTotalUncompressedBytes: 1000 }),
    /total uncompressed size exceeds the maximum/
  );

  // Under-declare the uncompressed size so the header cap cannot catch it;
  // inflation itself must still be bounded by the declared/actual size.
  const forged = Buffer.from(zip);
  const localOffset = forged.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const centralOffset = forged.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  forged.writeUInt32LE(8, localOffset + 22);
  forged.writeUInt32LE(8, centralOffset + 24);
  assert.throws(() => readZip(forged), /failed to inflate|size mismatch/);
});

test('validate/check validate project and .scm targets without writing files', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(t, path.join(tmp, 'sample-project'));
  const before = snapshotFiles(project);

  const projectResult = runCli(['validate', project]);
  assert.equal(projectResult.status, 0, projectResult.stderr);
  assert.match(projectResult.stdout, /Validation OK/);
  assert.match(projectResult.stdout, /screen Screen1: OK/);
  assert.match(projectResult.stdout, /com\.example\.clock\.Screen1/);
  assert.deepEqual(snapshotFiles(project), before, 'validate must not modify project files');

  const aliasResult = runCli(['check', project]);
  assert.equal(aliasResult.status, 0, aliasResult.stderr);
  assert.match(aliasResult.stdout, /Validation OK/);

  const scmPath = path.join(project, SCREEN_DIR, 'Screen1.scm');
  const scmResult = runCli(['validate', scmPath]);
  assert.equal(scmResult.status, 0, scmResult.stderr);
  assert.match(scmResult.stdout, /Validation OK/);
  assert.match(scmResult.stdout, /\(screen\)/);
  assert.deepEqual(snapshotFiles(project), before, 'validate .scm must not write .yail');
});

test('validate reports malformed .bky and missing referenced assets', (t) => {
  const tmp = tempDir(t);
  const badBkyProject = copySampleProject(t, path.join(tmp, 'bad-bky'));
  fs.writeFileSync(path.join(badBkyProject, SCREEN_DIR, 'Screen1.bky'), '<xml><block></xml>');
  const badBky = runCli(['validate', badBkyProject]);
  assert.notEqual(badBky.status, 0);
  assert.match(badBky.stdout, /Validation FAILED/);
  assert.match(badBky.stderr, /Invalid \.bky XML/);
  assert.equal(
    fs.existsSync(path.join(badBkyProject, SCREEN_DIR, 'Screen1.yail')),
    false,
    'failed validation must not write YAIL'
  );

  const emptyBkyProject = copySampleProject(t, path.join(tmp, 'empty-bky'));
  fs.writeFileSync(path.join(emptyBkyProject, SCREEN_DIR, 'Screen1.bky'), '');
  const emptyBky = runCli(['validate', emptyBkyProject]);
  assert.notEqual(emptyBky.status, 0);
  assert.match(emptyBky.stderr, /Invalid \.bky XML/);

  const wrongRootProject = copySampleProject(t, path.join(tmp, 'wrong-root-bky'));
  fs.writeFileSync(path.join(wrongRootProject, SCREEN_DIR, 'Screen1.bky'), '<foo></foo>');
  const wrongRoot = runCli(['validate', wrongRootProject]);
  assert.notEqual(wrongRoot.status, 0);
  assert.match(wrongRoot.stderr, /root element must be <xml>/);

  const { dir: multi } = buildMultiScreenProject(t, path.join(tmp, 'missing-asset'));
  fs.rmSync(path.join(multi, 'assets', 'images', 'bg.png'));
  const missingAsset = runCli(['validate', multi]);
  assert.notEqual(missingAsset.status, 0);
  assert.match(missingAsset.stderr, /referenced asset "images\/bg\.png"/);
  assert.match(missingAsset.stderr, /file not found/);
});

test('export packages fresh deterministic app-mode YAIL by default', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(t, path.join(tmp, 'sample-project'));
  const yailOnDisk = path.join(project, SCREEN_DIR, 'Screen1.yail');
  fs.writeFileSync(yailOnDisk, 'STALE-DISK-YAIL');

  const outA = path.join(tmp, 'a.aia');
  const outB = path.join(tmp, 'b.aia');
  const first = runCli(['export', project, '--out', outA]);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /fresh app-mode \(forRepl=false\)/);
  const second = runCli(['export', '--aia', project, '--out', outB]);
  assert.equal(second.status, 0, second.stderr);

  const bytesA = fs.readFileSync(outA);
  const bytesB = fs.readFileSync(outB);
  assert.deepEqual(bytesA, bytesB, 'repeated exports must be byte-identical');
  assert.equal(bytesA.readUInt32LE(0), 0x04034b50, 'archive must start with a ZIP local header');
  assert.equal(fs.readFileSync(yailOnDisk, 'utf8'), 'STALE-DISK-YAIL', 'export must not rewrite project files');

  const entries = readAiaEntries(outA);
  assert.deepEqual(
    [...entries.keys()].sort(),
    [
      'src/com/example/clock/Screen1.bky',
      'src/com/example/clock/Screen1.scm',
      'src/com/example/clock/Screen1.yail',
      'youngandroidproject/project.properties',
    ]
  );
  const yail = entries.get('src/com/example/clock/Screen1.yail').toString('utf8');
  assert.match(yail, /\(define-form com\.example\.clock\.Screen1 Screen1 #f\)/);
  assert.match(yail, /\(require <com\.google\.youngandroid\.runtime>\)/);
  assert.match(yail, /\(init-runtime\)/);
  assert.match(yail, /\(define-event Button1 Click\(\)/);
  assert.doesNotMatch(yail, /STALE-DISK-YAIL/);
  assert.doesNotMatch(yail, /\(clear-current-form\)/);
  assert.deepEqual(
    [...entries.get('src/com/example/clock/Screen1.scm')],
    [...fs.readFileSync(path.join(project, SCREEN_DIR, 'Screen1.scm'))]
  );
});

test('export --no-yail omits .yail and defaults to <project-dir>.aia', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(t, path.join(tmp, 'sample-project'));
  const result = runCli(['export', project, '--no-yail']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /omitted \(--no-yail\)/);
  const defaultOut = `${project}.aia`;
  assert.ok(fs.existsSync(defaultOut), 'default export path should be <project-dir>.aia');
  const names = readAiaEntries(defaultOut).keys();
  const list = [...names];
  assert.ok(list.includes('src/com/example/clock/Screen1.scm'));
  assert.ok(list.includes('src/com/example/clock/Screen1.bky'));
  assert.ok(list.includes('youngandroidproject/project.properties'));
  assert.ok(!list.some((name) => name.endsWith('.yail')), '--no-yail must omit all .yail entries');
});

test('export refuses invalid projects before writing an archive', (t) => {
  const tmp = tempDir(t);
  const { dir: project } = buildMultiScreenProject(t, path.join(tmp, 'invalid-export'));
  fs.rmSync(path.join(project, 'assets', 'images', 'bg.png'));
  const out = path.join(tmp, 'should-not-exist.aia');
  const result = runCli(['export', project, '--out', out]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Project validation failed/);
  assert.match(result.stderr, /referenced asset "images\/bg\.png"/);
  assert.equal(fs.existsSync(out), false);
});

test('export -> import -> validate -> generate-yail round-trips multi-screen projects and assets', (t) => {
  const tmp = tempDir(t);
  const { dir: project, assets } = buildMultiScreenProject(t, path.join(tmp, 'multi-screen'));
  const aia = path.join(tmp, 'multi-screen.aia');
  const exported = runCli(['export', project, '--out', aia]);
  assert.equal(exported.status, 0, exported.stderr);
  assert.match(exported.stdout, /screens: 2/);
  assert.match(exported.stdout, /assets: 3/);

  const entries = readAiaEntries(aia);
  const expectedNames = [
    'assets/images/bg.png',
    'assets/notes.txt',
    'assets/external_comps/com.example.ext/thing.aix',
    'src/com/example/clock/Screen1.bky',
    'src/com/example/clock/Screen1.scm',
    'src/com/example/clock/Screen1.yail',
    'src/com/example/clock/Screen2.bky',
    'src/com/example/clock/Screen2.scm',
    'src/com/example/clock/Screen2.yail',
    'youngandroidproject/project.properties',
  ].sort();
  assert.deepEqual([...entries.keys()].sort(), expectedNames);
  const screen2Yail = entries.get('src/com/example/clock/Screen2.yail').toString('utf8');
  assert.match(screen2Yail, /\(define-form com\.example\.clock\.Screen2 Screen2 #f\)/);

  const importedDir = path.join(tmp, 'imported');
  const imported = runCli(['import', aia, '--out', importedDir]);
  assert.equal(imported.status, 0, imported.stderr);
  assert.match(imported.stdout, /Validation OK/);

  for (const [name, data] of Object.entries(assets)) {
    const full = path.join(importedDir, 'assets', ...name.split('/'));
    assert.ok(fs.existsSync(full), `missing imported asset ${name}`);
    assert.deepEqual(fs.readFileSync(full), data, `asset bytes changed for ${name}`);
  }
  assert.ok(fs.existsSync(path.join(importedDir, SCREEN_DIR, 'Screen1.scm')));
  assert.ok(fs.existsSync(path.join(importedDir, SCREEN_DIR, 'Screen1.bky')));
  assert.ok(fs.existsSync(path.join(importedDir, SCREEN_DIR, 'Screen2.scm')));
  assert.ok(fs.existsSync(path.join(importedDir, SCREEN_DIR, 'Screen2.bky')));
  assert.ok(fs.existsSync(path.join(importedDir, 'youngandroidproject', 'project.properties')));

  const validated = runCli(['validate', importedDir]);
  assert.equal(validated.status, 0, validated.stderr);
  assert.match(validated.stdout, /screen Screen1: OK/);
  assert.match(validated.stdout, /screen Screen2: OK/);
  assert.match(validated.stdout, /assets: 3 file\(s\), 1 reference\(s\)/);

  const generated = runCli(['generate-yail', importedDir, '--screen', 'Screen2']);
  assert.equal(generated.status, 0, generated.stderr);
  assert.match(generated.stdout, /package: com\.example\.clock\.Screen2/);
  const generatedPath = path.join(importedDir, SCREEN_DIR, 'Screen2.yail');
  assert.ok(fs.existsSync(generatedPath));
  const regenerated = fs.readFileSync(generatedPath, 'utf8');
  assert.match(regenerated, /\(define-form com\.example\.clock\.Screen2 Screen2 #f\)/);
});

test('import rejects zip-slip, absolute, backslash, and symlink entries without writing', (t) => {
  const tmp = tempDir(t);
  const baseEntries = sampleProjectEntries();
  const cases = [
    {
      label: 'parent traversal',
      entry: { name: '../escape.txt', data: 'escaped' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'nested traversal',
      entry: { name: 'src/../../escape.txt', data: 'escaped' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'absolute path',
      entry: { name: '/abs-escape.txt', data: 'escaped' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'drive path',
      entry: { name: 'C:/escape.txt', data: 'escaped' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'backslash path',
      entry: { name: 'src\\..\\escape.txt', data: 'escaped' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'symlink entry',
      entry: { name: 'src/evil-link', data: '../outside', mode: 0o120777 },
      error: /symbolic links are not allowed/,
    },
    {
      label: 'case-fold collision',
      entry: { name: 'src/com/example/clock/SCREEN1.SCM', data: 'collides' },
      error: /duplicate entry name/,
    },
    {
      label: 'colon name',
      entry: { name: 'src/bad:name.scm', data: 'x' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'trailing dot name',
      entry: { name: 'assets/file.', data: 'x' },
      error: /Unsafe ZIP entry name/,
    },
    {
      label: 'reserved device name',
      entry: { name: 'assets/CON', data: 'x' },
      error: /Unsafe ZIP entry name/,
    },
  ];

  for (const testCase of cases) {
    const aiaPath = path.join(tmp, `bad-${testCase.label.replace(/\s+/g, '-')}.aia`);
    const outDir = path.join(tmp, `out-${testCase.label.replace(/\s+/g, '-')}`);
    fs.writeFileSync(aiaPath, makeRawZip([...baseEntries, testCase.entry]));
    const result = runCli(['import', aiaPath, '--out', outDir]);
    assert.notEqual(result.status, 0, `${testCase.label} must be rejected`);
    assert.match(result.stderr, testCase.error);
    assert.equal(fs.existsSync(outDir), false, `${testCase.label} must not create the output dir`);
    assert.equal(fs.existsSync(path.join(tmp, 'escape.txt')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'abs-escape.txt')), false);
  }

  const unicodeAia = path.join(tmp, 'bad-unicode-collision.aia');
  fs.writeFileSync(
    unicodeAia,
    makeRawZip([
      ...baseEntries,
      { name: 'src/com/example/clock/caf\u00e9.scm', data: 'a' },
      { name: 'src/com/example/clock/cafe\u0301.scm', data: 'b' },
    ])
  );
  const unicodeOut = path.join(tmp, 'out-unicode-collision');
  const unicodeResult = runCli(['import', unicodeAia, '--out', unicodeOut]);
  assert.notEqual(unicodeResult.status, 0);
  assert.match(unicodeResult.stderr, /duplicate entry name/);
  assert.equal(fs.existsSync(unicodeOut), false);
});

test('failed import leaves no partial project and allows retry into the same output', (t) => {
  const tmp = tempDir(t);
  const validEntries = sampleProjectEntries();
  const validAia = path.join(tmp, 'valid.aia');
  fs.writeFileSync(validAia, createZip(validEntries));

  const badBkyAia = path.join(tmp, 'bad-bky.aia');
  fs.writeFileSync(
    badBkyAia,
    makeRawZip(
      validEntries.map((entry) =>
        entry.name.endsWith('Screen1.bky')
          ? { name: entry.name, data: '<xml><block></xml>' }
          : entry
      )
    )
  );

  const outDir = path.join(tmp, 'out-retry');
  const failed = runCli(['import', badBkyAia, '--out', outDir]);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Imported project validation failed/);
  assert.equal(fs.existsSync(outDir), false, 'validation failure must not leave output');

  // A failed import into an existing empty directory leaves it empty.
  const emptyOut = path.join(tmp, 'out-empty');
  fs.mkdirSync(emptyOut);
  const failedEmpty = runCli(['import', badBkyAia, '--out', emptyOut]);
  assert.notEqual(failedEmpty.status, 0);
  assert.deepEqual(fs.readdirSync(emptyOut), []);

  // Retrying the same output directory after the failure succeeds.
  const retried = runCli(['import', validAia, '--out', outDir]);
  assert.equal(retried.status, 0, retried.stderr);
  assert.ok(fs.existsSync(path.join(outDir, SCREEN_DIR, 'Screen1.scm')));

  // A structural file/directory conflict fails during extraction and leaves
  // no partial output directory behind.
  const conflictAia = path.join(tmp, 'conflict.aia');
  fs.writeFileSync(
    conflictAia,
    makeRawZip([
      ...validEntries,
      { name: 'src/com/example/clock/conflict', data: 'file' },
      { name: 'src/com/example/clock/conflict/child.txt', data: 'child' },
    ])
  );
  const conflictOut = path.join(tmp, 'out-conflict');
  const conflictResult = runCli(['import', conflictAia, '--out', conflictOut]);
  assert.notEqual(conflictResult.status, 0);
  assert.equal(fs.existsSync(conflictOut), false, 'extraction failure must not leave output');
});

test('import verifies required files and refuses a non-empty output directory', (t) => {
  const tmp = tempDir(t);
  const propsEntry = sampleProjectEntries()[0];
  const scmEntry = sampleProjectEntries()[1];

  const noProps = path.join(tmp, 'no-props.aia');
  fs.writeFileSync(noProps, makeRawZip([scmEntry]));
  const noPropsResult = runCli(['import', noProps, '--out', path.join(tmp, 'out-no-props')]);
  assert.notEqual(noPropsResult.status, 0);
  assert.match(noPropsResult.stderr, /missing required youngandroidproject\/project\.properties/);
  assert.equal(fs.existsSync(path.join(tmp, 'out-no-props')), false);

  const noScreens = path.join(tmp, 'no-screens.aia');
  fs.writeFileSync(noScreens, makeRawZip([propsEntry]));
  const noScreensResult = runCli(['import', noScreens, '--out', path.join(tmp, 'out-no-screens')]);
  assert.notEqual(noScreensResult.status, 0);
  assert.match(noScreensResult.stderr, /no screen \.scm files found under src\//);
  assert.equal(fs.existsSync(path.join(tmp, 'out-no-screens')), false);

  const valid = path.join(tmp, 'valid.aia');
  fs.writeFileSync(valid, createZip(sampleProjectEntries()));
  const occupied = path.join(tmp, 'occupied');
  fs.mkdirSync(occupied);
  fs.writeFileSync(path.join(occupied, 'keep.txt'), 'do not overwrite');
  const occupiedResult = runCli(['import', valid, '--out', occupied]);
  assert.notEqual(occupiedResult.status, 0);
  assert.match(occupiedResult.stderr, /non-empty directory/);
  assert.equal(fs.readFileSync(path.join(occupied, 'keep.txt'), 'utf8'), 'do not overwrite');
});

test('validateProject exposes dry-run YAIL in memory for every screen', async (t) => {
  const tmp = tempDir(t);
  const { dir } = buildMultiScreenProject(t, path.join(tmp, 'api-validate'));
  const result = await validateProject({ target: dir, runtime: 'jsdom' });
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.scope, 'project');
  assert.equal(result.screens.length, 2);
  const byName = new Map(result.screens.map((screen) => [screen.name, screen]));
  assert.match(byName.get('Screen1').yail, /\(define-form com\.example\.clock\.Screen1 Screen1 #f\)/);
  assert.match(byName.get('Screen2').yail, /\(define-form com\.example\.clock\.Screen2 Screen2 #f\)/);
  assert.equal(fs.existsSync(path.join(dir, SCREEN_DIR, 'Screen1.yail')), false);
  assert.equal(fs.existsSync(path.join(dir, SCREEN_DIR, 'Screen2.yail')), false);
});
