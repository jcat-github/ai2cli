'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { runRoundtrip, DEFAULT_PROJECT } = require('../scripts/verify-roundtrip');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'verify-roundtrip.js');
const TEMP_PREFIX = 'ai2cli-roundtrip-';

function roundtripTemps() {
  return new Set(
    fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith(TEMP_PREFIX))
  );
}

test(
  'verify-roundtrip runs validate/lint/export/import and produces deterministic .aia output',
  { timeout: 120000 },
  () => {
    const before = roundtripTemps();
    const result = spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);

    const hashes = [...result.stdout.matchAll(/sha256=([0-9a-f]{64})/g)].map(
      (match) => match[1]
    );
    assert.ok(hashes.length >= 3, `expected export/export/summary hashes:\n${result.stdout}`);
    assert.ok(hashes.every((hash) => hash === hashes[0]), 'all .aia checksums must match');

    assert.match(result.stdout, /roundtrip: validate OK/);
    assert.match(result.stdout, /roundtrip: lint OK/);
    assert.match(result.stdout, /roundtrip: export #1 OK/);
    assert.match(result.stdout, /roundtrip: export #2 OK/);
    assert.match(result.stdout, /roundtrip: deterministic \.aia OK/);
    assert.match(result.stdout, /roundtrip: import OK/);
    assert.match(result.stdout, /roundtrip: validate imported project OK/);
    assert.match(result.stdout, /roundtrip: PASS/);

    const after = roundtripTemps();
    for (const name of after) {
      assert.ok(before.has(name), `temporary directory left behind: ${name}`);
    }
  }
);

test(
  'verify-roundtrip fails and cleans up for an invalid project',
  { timeout: 60000 },
  async () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-rt-fixture-'));
    try {
      const project = path.join(fixture, 'project');
      fs.cpSync(DEFAULT_PROJECT, project, { recursive: true });
      fs.rmSync(path.join(project, 'youngandroidproject', 'project.properties'));

      const before = roundtripTemps();
      await assert.rejects(
        () => runRoundtrip({ project, log: () => {} }),
        /roundtrip validate|validation/i
      );
      const after = roundtripTemps();
      for (const name of after) {
        assert.ok(before.has(name), `temporary directory left behind: ${name}`);
      }
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true });
    }
  }
);
