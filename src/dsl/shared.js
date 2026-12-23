'use strict';

// Shared DSL primitives: diagnostics, source locations, and color helpers.

const path = require('path');

const BLOCKLY_NS = 'https://developers.google.com/blockly/xml';
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const COMPONENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const SCREEN_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const TYPE_NAMES = ['text', 'number', 'boolean', 'list', 'dict', 'component', 'any'];
const TYPE_NAME_SET = new Set(TYPE_NAMES);

// Names that cannot be used as user-defined globals, procedures, or component
// instance names because they collide with DSL grammar keywords or builtins.
const DSL_KEYWORDS = new Set([
  'import',
  'screen',
  'var',
  'local',
  'let',
  'to',
  'when',
  'raw_xml',
  'if',
  'else',
  'for',
  'each',
  'in',
  'from',
  'step',
  'while',
  'break',
  'return',
  'true',
  'false',
  'and',
  'or',
  'not',
  'call',
  'any',
  'dict',
  'join',
  'spacer',
]);

class DslError extends Error {
  constructor(message, info) {
    super(message);
    this.name = 'DslError';
    if (info) {
      this.file = info.file || null;
      this.line = info.line || null;
      this.column = info.column || info.col || null;
    }
  }
}

function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

function makeDisplayPath(rootDir) {
  const root = rootDir ? path.resolve(rootDir) : null;
  return (file) => {
    const abs = path.resolve(file);
    if (root) {
      const rel = path.relative(root, abs);
      if (rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)) {
        return toPosix(rel);
      }
    }
    return toPosix(path.relative(process.cwd(), abs) || abs);
  };
}

function locLabel(label, line, col) {
  const safeLabel = label || '<dsl>';
  if (line) {
    return `${safeLabel}:${line}${col ? `:${col}` : ''}`;
  }
  return safeLabel;
}

function fail(label, line, col, message) {
  throw new DslError(`${locLabel(label, line, col)}: ${message}`);
}

function editDistance(left, right) {
  const a = [...String(left || '')];
  const b = [...String(right || '')];
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const distances = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0)
  );
  for (let i = 0; i <= a.length; i++) distances[i][0] = i;
  for (let j = 0; j <= b.length; j++) distances[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      distances[i][j] = Math.min(
        distances[i - 1][j] + 1,
        distances[i][j - 1] + 1,
        distances[i - 1][j - 1] + cost
      );
      // Treat an adjacent transposition as one edit so common typos such as
      // "Lbael" still point at "Label".
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        distances[i][j] = Math.min(distances[i][j], distances[i - 2][j - 2] + 1);
      }
    }
  }
  return distances[a.length][b.length];
}

function nearestNames(name, candidates, options = {}) {
  const wanted = String(name == null ? '' : name);
  if (!wanted) return [];
  const maxDistance =
    options.maxDistance === undefined
      ? Math.max(1, Math.min(3, Math.floor(wanted.length / 3)))
      : options.maxDistance;
  const limit = options.limit === undefined ? 2 : options.limit;
  const seen = new Set();
  const ranked = [];
  for (const candidate of candidates || []) {
    const value = String(candidate == null ? '' : candidate);
    if (!value || value === wanted || seen.has(value)) continue;
    seen.add(value);
    const distance = editDistance(wanted.toLowerCase(), value.toLowerCase());
    if (distance <= maxDistance) {
      ranked.push({ value, distance });
    }
  }
  ranked.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.value.length - b.value.length ||
      (a.value < b.value ? -1 : a.value > b.value ? 1 : 0)
  );
  return ranked.slice(0, limit).map((entry) => entry.value);
}

function suggestionSuffix(name, candidates, options = {}) {
  const matches = nearestNames(name, candidates, options);
  if (matches.length === 0) return '';
  if (matches.length === 1) return ` Did you mean "${matches[0]}"?`;
  return ` Did you mean "${matches[0]}" or "${matches[1]}"?`;
}

// Returns the first code point that cannot appear in XML 1.0 text, or null.
function findInvalidXmlChar(value) {
  for (const ch of String(value == null ? '' : value)) {
    const cp = ch.codePointAt(0);
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d) continue;
    if (cp >= 0x20 && cp <= 0xd7ff) continue;
    if (cp >= 0xe000 && cp <= 0xfffd) continue;
    if (cp >= 0x10000 && cp <= 0x10ffff) continue;
    return cp;
  }
  return null;
}

function formatXmlCodePoint(cp) {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

function stampFileLabels(node, file, fileLabel, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) {
    return;
  }
  seen.add(node);
  if (Object.prototype.hasOwnProperty.call(node, 'line')) {
    node.fileLabel = fileLabel;
    node.file = file;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      stampFileLabels(child, file, fileLabel, seen);
    }
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'file' || key === 'fileLabel') {
      continue;
    }
    const value = node[key];
    if (value && typeof value === 'object') {
      stampFileLabels(value, file, fileLabel, seen);
    }
  }
}

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------

const NAMED_COLOR_BLOCKS = new Map([
  ['FF000000', { type: 'color_black', field: '#000000' }],
  ['FFFFFFFF', { type: 'color_white', field: '#ffffff' }],
  ['FFFF0000', { type: 'color_red', field: '#ff0000' }],
  ['FFFFAFAF', { type: 'color_pink', field: '#ffafaf' }],
  ['FFFFC800', { type: 'color_orange', field: '#ffc800' }],
  ['FFFFFF00', { type: 'color_yellow', field: '#ffff00' }],
  ['FF00FF00', { type: 'color_green', field: '#00ff00' }],
  ['FF00FFFF', { type: 'color_cyan', field: '#00ffff' }],
  ['FF0000FF', { type: 'color_blue', field: '#0000ff' }],
  ['FFFF00FF', { type: 'color_magenta', field: '#ff00ff' }],
  ['FFCCCCCC', { type: 'color_light_gray', field: '#cccccc' }],
  ['FF888888', { type: 'color_gray', field: '#888888' }],
  ['FF444444', { type: 'color_dark_gray', field: '#444444' }],
]);

function normalizeColorHex(hex) {
  const raw = String(hex == null ? '' : hex).trim().replace(/^[#&]/, '');
  const body = /^[Hh]/.test(raw) ? raw.slice(1) : raw;
  if (!/^[0-9A-Fa-f]{6}$/.test(body) && !/^[0-9A-Fa-f]{8}$/.test(body)) {
    return null;
  }
  const upper = body.toUpperCase();
  return upper.length === 6 ? `FF${upper}` : upper;
}

function clampChannel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return null;
  }
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbChannelsToArgbHex(channels) {
  if (!Array.isArray(channels) || (channels.length !== 3 && channels.length !== 4)) {
    return null;
  }
  const vals = channels.map(clampChannel);
  if (vals.some((v) => v === null)) {
    return null;
  }
  const [r, g, b] = vals;
  const a = vals.length === 4 ? vals[3] : 255;
  const part = (n) => n.toString(16).padStart(2, '0').toUpperCase();
  return `${part(a)}${part(r)}${part(g)}${part(b)}`;
}

function parseColorString(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed) || /^#[0-9A-Fa-f]{8}$/.test(trimmed)) {
    return normalizeColorHex(trimmed.slice(1));
  }
  if (/^&[Hh][0-9A-Fa-f]{6}$/.test(trimmed) || /^&[Hh][0-9A-Fa-f]{8}$/.test(trimmed)) {
    return normalizeColorHex(trimmed.slice(2));
  }
  const match = /^rgba?\(\s*([^)]+)\)$/i.exec(trimmed);
  if (match) {
    const parts = match[1].split(',').map((part) => part.trim());
    if (parts.length === 3 || parts.length === 4) {
      const nums = parts.map((part) => Number(part));
      if (nums.every((n) => Number.isFinite(n))) {
        return rgbChannelsToArgbHex(nums);
      }
    }
  }
  return null;
}

function argbHexToSignedInt(hex) {
  const n = parseInt(hex, 16);
  const signed = n >= 0x80000000 ? n - 0x100000000 : n;
  return String(signed);
}

function argbHexToScm(hex) {
  return `&H${String(hex).toUpperCase()}`;
}

// App Inventor encodes component Width/Height as an integer:
//   > 0                fixed size in responsive units
//   -1                 automatic / wrap content
//   -2                 fill parent
//   -1000 - P          P% of the screen dimension (P = 0..100)
function dimensionValueError(propName, numeric) {
  if (!Number.isInteger(numeric)) {
    return (
      `${propName} must be an integer (got ${numeric}); use a positive integer, ` +
      '-1 (wrap content), -2 (fill parent), or -1000 - P (percentage)'
    );
  }
  if (numeric >= 1 || numeric === -1 || numeric === -2) {
    return null;
  }
  if (numeric >= -1100 && numeric <= -1000) {
    return null;
  }
  return (
    `invalid ${propName} ${numeric}: use a positive integer for a fixed size, ` +
    '-1 for automatic/wrap content, -2 for fill parent, or -1000 - P for P% ' +
    '(P = 0..100, e.g. -1092 for 92%)'
  );
}

module.exports = {
  BLOCKLY_NS,
  IDENT_RE,
  COMPONENT_NAME_RE,
  SCREEN_RE,
  TYPE_NAMES,
  TYPE_NAME_SET,
  DSL_KEYWORDS,
  DslError,
  toPosix,
  makeDisplayPath,
  locLabel,
  fail,
  editDistance,
  nearestNames,
  suggestionSuffix,
  findInvalidXmlChar,
  formatXmlCodePoint,
  stampFileLabels,
  NAMED_COLOR_BLOCKS,
  normalizeColorHex,
  clampChannel,
  rgbChannelsToArgbHex,
  parseColorString,
  argbHexToSignedInt,
  argbHexToScm,
  dimensionValueError,
};
