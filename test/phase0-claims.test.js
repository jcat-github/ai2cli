'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'verify-claim-evidence.js');
const {
  parseClaimRows,
  parseTestTitles,
  verifyClaimEvidence,
} = require(SCRIPT);

function makeFixture(t, { roadmap, files }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-claim-evidence-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'ROADMAP.md'), roadmap);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

test('phase 0 claim evidence verifier passes for the repository', () => {
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(
    result.stdout,
    /claim-evidence: OK: 8 claim row\(s\) mapped to \d+ named test\(s\) in 2 file\(s\)/
  );
});

test('phase 0 claim evidence verifier falls back to embedded claims when the roadmap is absent', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-claim-evidence-no-roadmap-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  for (const file of ['preview.test.js', 'extensions-and-multiscreen.test.js']) {
    fs.copyFileSync(path.join(ROOT, 'test', file), path.join(dir, 'test', file));
  }
  const result = verifyClaimEvidence({ rootDir: dir });
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.rows.length, 8);
  assert.equal(result.mappedTests.length, 11);
});

test('phase 0 claim evidence verifier detects unmapped rows and missing tests without touching the repo', (t) => {
  const roadmap = [
    '# Roadmap',
    '',
    '### Phase 0 — Fixture',
    '',
    '| Claim | Required evidence |',
    '| --- | --- |',
    '| Row A | evidence A |',
    '| Row B | evidence B |',
    '| `code` Row C | evidence C |',
    '',
    '### Phase 1 — Later',
    '',
    '| Claim | Required evidence |',
    '| --- | --- |',
    '| Should not parse | ignored |',
    '',
  ].join('\n');
  const testSource = [
    "const test = require('node:test');",
    "test('covers row A', () => {});",
    'test(',
    "  'covers row B across lines',",
    '  () => {}',
    ');',
    "/* test('commented out row C', () => {}); */",
    '// test("line comment row C", () => {});',
    '',
  ].join('\n');
  const root = makeFixture(t, { roadmap, files: { 'test/claims.test.js': testSource } });

  const rows = parseClaimRows(roadmap);
  assert.deepEqual(rows.map((row) => row.claim), ['Row A', 'Row B', '`code` Row C']);
  assert.deepEqual(parseTestTitles(testSource), ['covers row A', 'covers row B across lines']);

  const validMapping = {
    'Row A': [{ file: 'test/claims.test.js', title: 'covers row A' }],
    'Row B': [{ file: 'test/claims.test.js', title: 'covers row B across lines' }],
    '`code` Row C': [{ file: 'test/claims.test.js', title: 'covers row B across lines' }],
  };
  const valid = verifyClaimEvidence({ rootDir: root, mapping: validMapping });
  assert.equal(valid.ok, true, valid.errors.join('; '));
  assert.equal(valid.rows.length, 3);
  assert.equal(valid.mappedTests.length, 3);

  const missingRowMapping = verifyClaimEvidence({
    rootDir: root,
    mapping: {
      'Row A': [{ file: 'test/claims.test.js', title: 'covers row A' }],
      'Row B': [{ file: 'test/claims.test.js', title: 'covers row B across lines' }],
    },
  });
  assert.equal(missingRowMapping.ok, false);
  assert.ok(
    missingRowMapping.errors.some(
      (error) => error.includes('no covering test mapping') && error.includes('Row C')
    )
  );

  const missingTest = verifyClaimEvidence({
    rootDir: root,
    mapping: {
      ...validMapping,
      'Row B': [{ file: 'test/claims.test.js', title: 'renamed or missing title' }],
    },
  });
  assert.equal(missingTest.ok, false);
  assert.ok(
    missingTest.errors.some(
      (error) =>
        error.includes('renamed or missing title') && error.includes('test/claims.test.js')
    )
  );

  const missingFile = verifyClaimEvidence({
    rootDir: root,
    mapping: {
      ...validMapping,
      'Row A': [{ file: 'test/missing.test.js', title: 'covers row A' }],
    },
  });
  assert.equal(missingFile.ok, false);
  assert.ok(
    missingFile.errors.some(
      (error) =>
        error.includes('missing or unreadable') && error.includes('test/missing.test.js')
    )
  );

  const staleMapping = verifyClaimEvidence({
    rootDir: root,
    mapping: {
      ...validMapping,
      'Stale claim': [{ file: 'test/claims.test.js', title: 'covers row A' }],
    },
  });
  assert.equal(staleMapping.ok, false);
  assert.ok(staleMapping.errors.some((error) => error.includes('Stale claim')));
});
