'use strict';

const fs = require('fs');

// Minimal Java .properties parser matching the subset used by App Inventor's
// youngandroidproject/project.properties: key=value lines, #/! comments.
function parseJavaProperties(source) {
  const result = {};
  const lines = String(source).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }
    const idx = trimmed.indexOf('=');
    if (idx === -1) {
      continue;
    }
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    result[key] = value;
  }
  return result;
}

function readJavaProperties(file) {
  return parseJavaProperties(fs.readFileSync(file, 'utf8'));
}

module.exports = { parseJavaProperties, readJavaProperties };
