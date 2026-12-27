'use strict';

// Lexer for the modular .ai2 DSL.

const { fail, findInvalidXmlChar, formatXmlCodePoint } = require('./shared');

const TWO_CHAR_OPS = new Set(['..', '->', '=>', '==', '!=', '<=', '>=']);
const SINGLE_CHAR_OPS = new Set('{}()[],:;.+-*/^=<>'.split(''));

function tokenize(source, label, options = {}) {
  const text = String(source == null ? '' : source);
  const tokens = [];
  const comments = [];
  const collectComments = Boolean(options.collectComments);
  const len = text.length;
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = () => {
    const ch = text[i++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };
  const push = (type, value, l, c) => tokens.push({ type, value, line: l, col: c });
  const error = (message, l = line, c = col) => fail(label, l, c, message);

  while (i < len) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance();
      continue;
    }
    if (ch === '\n') {
      const l = line;
      const c = col;
      advance();
      push('NEWLINE', '\n', l, c);
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const l = line;
      const c = col;
      const start = i;
      while (i < len && text[i] !== '\n') {
        advance();
      }
      if (collectComments) {
        comments.push({ kind: 'line', text: text.slice(start, i), line: l, col: c });
      }
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const l = line;
      const c = col;
      const start = i;
      advance();
      advance();
      let closed = false;
      while (i < len) {
        if (text[i] === '*' && text[i + 1] === '/') {
          advance();
          advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        error('Unterminated block comment', l, c);
      }
      if (collectComments) {
        comments.push({ kind: 'block', text: text.slice(start, i), line: l, col: c });
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const l = line;
      const c = col;
      const triple = quote.repeat(3);
      if (text.startsWith(triple, i)) {
        advance();
        advance();
        advance();
        const start = i;
        let closed = false;
        let value = '';
        while (i < len) {
          if (text.startsWith(triple, i)) {
            value = text.slice(start, i);
            advance();
            advance();
            advance();
            closed = true;
            break;
          }
          advance();
        }
        if (!closed) {
          error('Unterminated triple-quoted string', l, c);
        }
        const badTriple = findInvalidXmlChar(value);
        if (badTriple !== null) {
          error(
            `Invalid XML character ${formatXmlCodePoint(badTriple)} in triple-quoted string`,
            l,
            c
          );
        }
        push('TRIPLE', value, l, c);
        continue;
      }
      advance();
      let value = '';
      let closed = false;
      while (i < len) {
        const cur = text[i];
        if (cur === quote) {
          advance();
          closed = true;
          break;
        }
        if (cur === '\n') {
          error('Unterminated string literal', l, c);
        }
        if (cur === '\\') {
          const el = line;
          const ec = col;
          advance();
          if (i >= len) {
            break;
          }
          const esc = advance();
          switch (esc) {
            case 'n':
              value += '\n';
              break;
            case 'r':
              value += '\r';
              break;
            case 't':
              value += '\t';
              break;
            case '0':
              value += '\0';
              break;
            case '\\':
              value += '\\';
              break;
            case '"':
              value += '"';
              break;
            case "'":
              value += "'";
              break;
            case 'u': {
              let hex = '';
              for (let k = 0; k < 4; k++) {
                const h = text[i];
                if (!h || !/[0-9A-Fa-f]/.test(h)) {
                  error('Invalid \\uXXXX escape in string literal', el, ec);
                }
                hex += advance();
              }
              value += String.fromCharCode(parseInt(hex, 16));
              break;
            }
            default:
              error(
                `Unsupported escape sequence "\\${esc}" in string literal ` +
                  '(supported: \\n, \\r, \\t, \\0, \\\\, \\", \\\', \\uXXXX)',
                el,
                ec
              );
          }
        } else {
          value += cur;
          advance();
        }
      }
      if (!closed) {
        error('Unterminated string literal', l, c);
      }
      const badString = findInvalidXmlChar(value);
      if (badString !== null) {
        error(
          `Invalid XML character ${formatXmlCodePoint(badString)} in string literal`,
          l,
          c
        );
      }
      push('STRING', value, l, c);
      continue;
    }
    if (ch === '#') {
      const l = line;
      const c = col;
      advance();
      let hex = '';
      while (i < len && /[0-9A-Fa-f]/.test(text[i])) {
        hex += advance();
      }
      if (!/^(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(hex)) {
        error(`Invalid color literal "#${hex}" (expected #RRGGBB or #AARRGGBB)`, l, c);
      }
      push('COLOR', hex, l, c);
      continue;
    }
    if (ch === '&' && (text[i + 1] === 'H' || text[i + 1] === 'h')) {
      const l = line;
      const c = col;
      advance();
      advance();
      let hex = '';
      while (i < len && /[0-9A-Fa-f]/.test(text[i])) {
        hex += advance();
      }
      if (!/^(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(hex)) {
        error(`Invalid color literal "&H${hex}" (expected &HAARRGGBB or &HRRGGBB)`, l, c);
      }
      push('COLOR', hex, l, c);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const l = line;
      const c = col;
      const start = i;
      while (i < len && /[0-9]/.test(text[i])) {
        advance();
      }
      if (text[i] === '.' && /[0-9]/.test(text[i + 1] || '')) {
        advance();
        while (i < len && /[0-9]/.test(text[i])) {
          advance();
        }
      }
      if (text[i] === 'e' || text[i] === 'E') {
        let j = i + 1;
        if (text[j] === '+' || text[j] === '-') {
          j++;
        }
        if (/[0-9]/.test(text[j] || '')) {
          advance();
          if (text[i] === '+' || text[i] === '-') {
            advance();
          }
          while (i < len && /[0-9]/.test(text[i])) {
            advance();
          }
        }
      }
      push('NUMBER', text.slice(start, i), l, c);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const l = line;
      const c = col;
      const start = i;
      while (i < len && /[A-Za-z0-9_]/.test(text[i])) {
        advance();
      }
      push('IDENT', text.slice(start, i), l, c);
      continue;
    }
    const l = line;
    const c = col;
    const two = text.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      advance();
      advance();
      push(two, two, l, c);
      continue;
    }
    if (SINGLE_CHAR_OPS.has(ch)) {
      advance();
      push(ch, ch, l, c);
      continue;
    }
    error(`Unexpected character ${JSON.stringify(ch)}`, l, c);
  }
  push('EOF', '', line, col);
  if (collectComments) {
    tokens.comments = comments;
  }
  return tokens;
}

module.exports = {
  tokenize,
};
