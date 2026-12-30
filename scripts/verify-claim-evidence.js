#!/usr/bin/env node
'use strict';

// Verifies the Phase 0 "Claim evidence map": every row in the claim table in
// docs/ROADMAP.md (when present) must map to named regression test(s) that
// actually exist in the repository. The roadmap is a local-only planning doc,
// so when it is absent the verifier falls back to the embedded claim list in
// CLAIM_EVIDENCE_MAP. Exits nonzero when a claim row is unmapped, a mapping is
// stale, a test file is missing, or a mapped test title is absent.

const fs = require('fs');
const path = require('path');

const CLAIM_EVIDENCE_MAP = {
  'Shutdown aborts in-flight `/_values`': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge aborts an in-flight /_values poll promptly on stop',
    },
  ],
  'Sequence mismatch resets only seq/macro': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge recovers a lost sequence without re-uploading unchanged assets',
    },
  ],
  'Invalid `.ai2` edit keeps last-good YAIL': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge compiles .ai2 edits into one rebuild/push and keeps last good YAIL',
    },
  ],
  'Watcher suppression prevents compile/push loop': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge compiles .ai2 edits into one rebuild/push and keeps last good YAIL',
    },
  ],
  '`/_extensions` fallback encoding': [
    {
      file: 'test/extensions-and-multiscreen.test.js',
      title: 'preview /_extensions accepts the comma extension encoding',
    },
    {
      file: 'test/extensions-and-multiscreen.test.js',
      title:
        'preview /_extensions falls back to the JSON array encoding when the comma form is rejected',
    },
    {
      file: 'test/extensions-and-multiscreen.test.js',
      title: 'preview /_extensions reports an error when both encodings are rejected',
    },
  ],
  '`_serveAsset` rejects symlink escape': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge rejects symlinked assets that resolve outside assetsDir',
    },
  ],
  '`readBody` oversize maps to 413': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge maps oversized /rendezvous request bodies to 413',
    },
    {
      file: 'test/preview.test.js',
      title: 'readBody maps oversized bodies to 413 so handlers can still respond',
    },
  ],
  '`_isCrossOrigin` wired into rendezvous/screen endpoints': [
    {
      file: 'test/preview.test.js',
      title: 'preview bridge rejects cross-origin browser requests and wildcard CORS',
    },
  ],
};

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_ROADMAP = path.join(DEFAULT_ROOT, 'docs', 'ROADMAP.md');

function normalizeClaim(claim) {
  return String(claim).replace(/\s+/g, ' ').trim();
}

function splitTableRow(line) {
  const trimmed = String(line).trim();
  if (!trimmed.startsWith('|')) {
    return null;
  }
  const body = trimmed.endsWith('|') ? trimmed.slice(1, -1) : trimmed.slice(1);
  const cells = [];
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && body[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseClaimRows(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  let phase0Start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^###\s+Phase\s+0\b/.test(lines[i])) {
      phase0Start = i;
      break;
    }
  }
  if (phase0Start === -1) {
    throw new Error('Could not find the "### Phase 0" section in docs/ROADMAP.md');
  }

  let headerIndex = -1;
  for (let i = phase0Start + 1; i < lines.length; i++) {
    if (/^###\s+/.test(lines[i])) {
      break;
    }
    const cells = splitTableRow(lines[i]);
    if (
      cells &&
      cells.length >= 2 &&
      normalizeClaim(cells[0]) === 'Claim' &&
      normalizeClaim(cells[1]) === 'Required evidence'
    ) {
      headerIndex = i;
      break;
    }
  }
  if (headerIndex === -1) {
    throw new Error('Could not find the Phase 0 claim evidence table in docs/ROADMAP.md');
  }

  let i = headerIndex + 1;
  while (i < lines.length && lines[i].trim() === '') {
    i++;
  }
  const separator = i < lines.length ? lines[i].trim() : '';
  if (!/^\|[\s:|-]+\|$/.test(separator) || !/-{3,}/.test(separator)) {
    throw new Error('Phase 0 claim evidence table is missing its header separator row');
  }
  i++;

  const rows = [];
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim().startsWith('|')) {
      break;
    }
    const cells = splitTableRow(line);
    if (!cells || cells.length < 2) {
      throw new Error(`Malformed Phase 0 claim row: ${line.trim()}`);
    }
    const claim = normalizeClaim(cells[0]);
    if (!claim) {
      throw new Error(`Phase 0 claim row is missing a claim: ${line.trim()}`);
    }
    rows.push({ claim, evidence: normalizeClaim(cells[1]) });
  }
  if (rows.length === 0) {
    throw new Error('Phase 0 claim evidence table has no rows');
  }
  return rows;
}

// Extract the string-literal titles of test(...) / it(...) declarations while
// skipping comments and other string literals. Handles single, double, and
// template quotes as well as multi-line declaration formatting.
function parseTestTitles(source) {
  const text = String(source);
  const titles = [];
  const n = text.length;
  const isIdentStart = (ch) => Boolean(ch) && /[A-Za-z_$]/.test(ch);
  const isIdentPart = (ch) => Boolean(ch) && /[A-Za-z0-9_$]/.test(ch);

  const skipCommentOrWhitespace = (index) => {
    let i = index;
    for (;;) {
      while (i < n && /\s/.test(text[i])) {
        i++;
      }
      if (text[i] === '/' && text[i + 1] === '/') {
        i += 2;
        while (i < n && text[i] !== '\n') {
          i++;
        }
        continue;
      }
      if (text[i] === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
          i++;
        }
        i = Math.min(n, i + 2);
        continue;
      }
      return i;
    }
  };

  const readQuoted = (index) => {
    const quote = text[index];
    if (quote !== "'" && quote !== '"' && quote !== '`') {
      return null;
    }
    let i = index + 1;
    let value = '';
    while (i < n) {
      const ch = text[i];
      if (ch === '\\') {
        const next = text[i + 1];
        if (next === undefined) {
          return null;
        }
        if (next === 'u') {
          const hex = text.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            value += String.fromCharCode(parseInt(hex, 16));
            i += 6;
            continue;
          }
        }
        if (next === 'x') {
          const hex = text.slice(i + 2, i + 4);
          if (/^[0-9a-fA-F]{2}$/.test(hex)) {
            value += String.fromCharCode(parseInt(hex, 16));
            i += 4;
            continue;
          }
        }
        const simple = {
          n: '\n',
          r: '\r',
          t: '\t',
          b: '\b',
          f: '\f',
          v: '\v',
          0: '\0',
        };
        value += Object.prototype.hasOwnProperty.call(simple, next) ? simple[next] : next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        return { value, end: i + 1 };
      }
      if (ch === '\n' && quote !== '`') {
        return null;
      }
      if (quote === '`' && ch === '$' && text[i + 1] === '{') {
        // Titles with template interpolation are not used in this repository.
        return null;
      }
      value += ch;
      i++;
    }
    return null;
  };

  const skipQuoted = (index) => {
    const quote = text[index];
    let i = index + 1;
    while (i < n) {
      const ch = text[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) {
        return i + 1;
      }
      if (quote === '`' && ch === '$' && text[i + 1] === '{') {
        i = skipTemplateExpression(i + 2);
        continue;
      }
      i++;
    }
    return n;
  };

  const skipTemplateExpression = (index) => {
    let i = index;
    let depth = 1;
    while (i < n) {
      const ch = text[i];
      if (ch === '/' && text[i + 1] === '/') {
        i += 2;
        while (i < n && text[i] !== '\n') {
          i++;
        }
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
          i++;
        }
        i = Math.min(n, i + 2);
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        i = skipQuoted(i);
        continue;
      }
      if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          return i + 1;
        }
      }
      i++;
    }
    return n;
  };

  const canStartRegex = (index) => {
    let j = index - 1;
    while (j >= 0 && /\s/.test(text[j])) {
      j--;
    }
    if (j < 0) {
      return true;
    }
    const ch = text[j];
    if ('([{,;:=!&|?+-*%^~<>'.includes(ch)) {
      return true;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let start = j;
      while (start > 0 && /[A-Za-z0-9_$]/.test(text[start - 1])) {
        start--;
      }
      const word = text.slice(start, j + 1);
      return [
        'return',
        'throw',
        'case',
        'delete',
        'void',
        'typeof',
        'instanceof',
        'in',
        'of',
        'yield',
        'await',
        'else',
        'do',
      ].includes(word);
    }
    return false;
  };

  const skipRegex = (index) => {
    let i = index + 1;
    let inClass = false;
    while (i < n) {
      const ch = text[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '[') {
        inClass = true;
      } else if (ch === ']') {
        inClass = false;
      } else if (ch === '/' && !inClass) {
        i++;
        while (i < n && /[A-Za-z]/.test(text[i])) {
          i++;
        }
        return i;
      } else if (ch === '\n') {
        return i;
      }
      i++;
    }
    return n;
  };

  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') {
      i += 2;
      while (i < n && text[i] !== '\n') {
        i++;
      }
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        i++;
      }
      i = Math.min(n, i + 2);
      continue;
    }
    if (ch === '/' && canStartRegex(i)) {
      i = skipRegex(i);
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipQuoted(i);
      continue;
    }
    if (isIdentStart(ch) && (i === 0 || !isIdentPart(text[i - 1]))) {
      let j = i + 1;
      while (j < n && isIdentPart(text[j])) {
        j++;
      }
      const identifier = text.slice(i, j);
      if (identifier === 'test' || identifier === 'it') {
        let k = j;
        for (;;) {
          const afterWs = skipCommentOrWhitespace(k);
          if (text[afterWs] === '.') {
            let m = afterWs + 1;
            while (m < n && /\s/.test(text[m])) {
              m++;
            }
            if (!isIdentStart(text[m])) {
              k = afterWs;
              break;
            }
            let e = m + 1;
            while (e < n && isIdentPart(text[e])) {
              e++;
            }
            k = e;
            continue;
          }
          k = afterWs;
          break;
        }
        if (text[k] === '(') {
          const titleStart = skipCommentOrWhitespace(k + 1);
          const title = readQuoted(titleStart);
          if (title) {
            titles.push(title.value);
          }
        }
      }
      i = j;
      continue;
    }
    i++;
  }
  return titles;
}

function verifyClaimEvidence({
  rootDir = DEFAULT_ROOT,
  roadmapPath = path.join(rootDir, 'docs', 'ROADMAP.md'),
  mapping = CLAIM_EVIDENCE_MAP,
} = {}) {
  const errors = [];
  let rows;
  try {
    rows = parseClaimRows(fs.readFileSync(roadmapPath, 'utf8'));
  } catch (err) {
    const defaultRoadmapPath = path.join(rootDir, 'docs', 'ROADMAP.md');
    if (err && err.code === 'ENOENT' && roadmapPath === defaultRoadmapPath) {
      const claims = Object.keys(mapping || {});
      if (claims.length === 0) {
        return {
          ok: false,
          errors: [`Roadmap is absent and no embedded claim mapping is available: ${roadmapPath}`],
          rows: [],
          mappedTests: [],
        };
      }
      rows = claims.map((claim) => ({ claim: normalizeClaim(claim), evidence: '' }));
    } else {
      return {
        ok: false,
        errors: [err && err.message ? err.message : String(err)],
        rows: [],
        mappedTests: [],
      };
    }
  }

  const rowClaims = new Set(rows.map((row) => row.claim));
  const mappingByClaim = new Map();
  for (const [claim, targets] of Object.entries(mapping || {})) {
    const normalized = normalizeClaim(claim);
    if (mappingByClaim.has(normalized)) {
      errors.push(`Duplicate claim mapping entry: "${normalized}"`);
      continue;
    }
    mappingByClaim.set(normalized, { claim, targets });
  }

  for (const row of rows) {
    if (!mappingByClaim.has(row.claim)) {
      errors.push(`Claim row has no covering test mapping: "${row.claim}"`);
    }
  }
  for (const [normalized, entry] of mappingByClaim) {
    if (!rowClaims.has(normalized)) {
      errors.push(
        `Mapping references a claim not present in the Phase 0 table: "${entry.claim}"`
      );
    }
  }

  const titlesByFile = new Map();
  const mappedTests = [];
  for (const row of rows) {
    const entry = mappingByClaim.get(row.claim);
    if (!entry) {
      continue;
    }
    const targets = Array.isArray(entry.targets) ? entry.targets : [];
    if (targets.length === 0) {
      errors.push(`Claim row maps to no tests: "${row.claim}"`);
      continue;
    }
    for (const target of targets) {
      if (
        !target ||
        typeof target.file !== 'string' ||
        target.file.trim() === '' ||
        typeof target.title !== 'string' ||
        target.title.trim() === ''
      ) {
        errors.push(`Claim row has a malformed test mapping: "${row.claim}"`);
        continue;
      }
      const filePath = path.resolve(rootDir, target.file);
      if (!titlesByFile.has(filePath)) {
        try {
          titlesByFile.set(filePath, parseTestTitles(fs.readFileSync(filePath, 'utf8')));
        } catch (err) {
          titlesByFile.set(filePath, null);
          errors.push(
            `Mapped test file is missing or unreadable: ${target.file} ` +
              `(${err && err.code ? err.code : err && err.message ? err.message : String(err)})`
          );
        }
      }
      const titles = titlesByFile.get(filePath);
      if (!titles) {
        continue;
      }
      if (!titles.includes(target.title)) {
        errors.push(
          `Mapped test "${target.title}" was not found in ${target.file} ` +
            `(claim: "${row.claim}")`
        );
        continue;
      }
      mappedTests.push({ claim: row.claim, file: target.file, title: target.title });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    rows,
    mappedTests,
  };
}

function runCli() {
  const result = verifyClaimEvidence();
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`claim-evidence: ${error}`);
    }
    console.error(`claim-evidence: FAILED with ${result.errors.length} problem(s)`);
    return 1;
  }
  const files = new Set(result.mappedTests.map((entry) => entry.file));
  console.log(
    `claim-evidence: OK: ${result.rows.length} claim row(s) mapped to ` +
      `${result.mappedTests.length} named test(s) in ${files.size} file(s)`
  );
  return 0;
}

if (require.main === module) {
  process.exitCode = runCli();
}

module.exports = {
  CLAIM_EVIDENCE_MAP,
  parseClaimRows,
  parseTestTitles,
  normalizeClaim,
  verifyClaimEvidence,
  runCli,
};
