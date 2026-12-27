'use strict';

// Blockly XML serialization and .bky block emission.

const {
  BLOCKLY_NS,
  DslError,
  NAMED_COLOR_BLOCKS,
  normalizeColorHex,
  argbHexToSignedInt,
  parseColorString,
  dimensionValueError,
  fail,
  findInvalidXmlChar,
  formatXmlCodePoint,
  locLabel,
  DSL_KEYWORDS,
  suggestionSuffix,
} = require('./shared');
const {
  createBuiltins,
  DICT_VALUE_METHODS,
  DICT_STATEMENT_METHODS,
  STATEMENT_ONLY_BUILTINS,
  BUILTIN_NAMES,
} = require('./builtins');
const { isColorProperty, componentReferenceInfo } = require('./registry');

const RESERVED_LOCAL_NAMES = new Set([...DSL_KEYWORDS, ...BUILTIN_NAMES]);

function escapeXmlCommon(value, inAttribute) {
  const text = String(value == null ? '' : value);
  const bad = findInvalidXmlChar(text);
  if (bad !== null) {
    throw new DslError(`Cannot emit invalid XML character ${formatXmlCodePoint(bad)}`);
  }
  const pattern = inAttribute ? /[&<>"'\r\n\t]/g : /[&<>"'\r]/g;
  return text.replace(pattern, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&apos;';
      case '\r':
        return '&#13;';
      case '\n':
        return '&#10;';
      case '\t':
        return '&#9;';
      default:
        return ch;
    }
  });
}

function escapeXmlText(value) {
  return escapeXmlCommon(value, false);
}

function escapeXmlAttr(value) {
  return escapeXmlCommon(value, true);
}

function blockNode(type, options = {}) {
  return {
    kind: 'block',
    type,
    id: options.id,
    x: options.x,
    y: options.y,
    mutation: options.mutation || null,
    fields: options.fields || [],
    values: options.values || [],
    statements: options.statements || [],
    next: null,
  };
}

function rawNode(xml, source, options = {}) {
  return {
    kind: 'raw',
    xml: String(xml == null ? '' : xml).trim(),
    next: null,
    validateRoot: options.validateRoot !== false,
    sourceLabel: source && source.fileLabel,
    line: source && source.line,
    col: source && source.col,
  };
}

function mutationNode(attrs, children) {
  return {
    kind: 'element',
    tag: 'mutation',
    attrs: attrs || {},
    children: (children || []).map((child) => ({
      kind: 'element',
      tag: child.tag,
      attrs: child.attrs || {},
      children: [],
    })),
  };
}

function chainNodes(nodes) {
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].next = nodes[i + 1];
  }
  return nodes[0] || null;
}

function serializeElementAttrs(attrs) {
  return Object.entries(attrs || {})
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => ` ${key}="${escapeXmlAttr(value)}"`)
    .join('');
}

function serializeXmlNode(node, level) {
  const pad = '  '.repeat(level);
  if (node.kind === 'raw') {
    return serializeRawNode(node, level);
  }
  if (node.kind === 'element') {
    const attrs = serializeElementAttrs(node.attrs);
    if (!node.children || node.children.length === 0) {
      return `${pad}<${node.tag}${attrs} />`;
    }
    const inner = node.children.map((child) => serializeXmlNode(child, level + 1)).join('\n');
    return `${pad}<${node.tag}${attrs}>\n${inner}\n${pad}</${node.tag}>`;
  }
  const attrs = [];
  attrs.push(`type="${escapeXmlAttr(node.type)}"`);
  if (node.id !== undefined && node.id !== null) {
    attrs.push(`id="${escapeXmlAttr(node.id)}"`);
  }
  if (node.x !== undefined && node.x !== null) {
    attrs.push(`x="${escapeXmlAttr(node.x)}"`);
  }
  if (node.y !== undefined && node.y !== null) {
    attrs.push(`y="${escapeXmlAttr(node.y)}"`);
  }
  const lines = [`${pad}<block ${attrs.join(' ')}>`];
  if (node.mutation) {
    lines.push(serializeXmlNode(node.mutation, level + 1));
  }
  for (const field of node.fields) {
    lines.push(
      `${pad}  <field name="${escapeXmlAttr(field.name)}">${escapeXmlText(field.value)}</field>`
    );
  }
  for (const value of node.values) {
    if (!value.block) {
      continue;
    }
    lines.push(`${pad}  <value name="${escapeXmlAttr(value.name)}">`);
    lines.push(serializeXmlNode(value.block, level + 2));
    lines.push(`${pad}  </value>`);
  }
  for (const statement of node.statements) {
    if (!statement.blocks || statement.blocks.length === 0) {
      lines.push(`${pad}  <statement name="${escapeXmlAttr(statement.name)}"></statement>`);
      continue;
    }
    const first = chainNodes(statement.blocks.slice());
    lines.push(`${pad}  <statement name="${escapeXmlAttr(statement.name)}">`);
    lines.push(serializeXmlNode(first, level + 2));
    lines.push(`${pad}  </statement>`);
  }
  if (node.next) {
    lines.push(`${pad}  <next>`);
    lines.push(serializeXmlNode(node.next, level + 2));
    lines.push(`${pad}  </next>`);
  }
  lines.push(`${pad}</block>`);
  return lines.join('\n');
}

function rawXmlFail(loc, reason) {
  throw new DslError(
    `${loc}: raw_xml must be a single well-formed <block> root element${reason ? ` (${reason})` : ''}`
  );
}

function validateRawTagAttributes(raw, loc) {
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /\s/.test(raw[i])) i++;
    if (i >= raw.length) return;
    const nameStart = i;
    while (i < raw.length && !/[\s=]/.test(raw[i])) i++;
    const name = raw.slice(nameStart, i);
    if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(name)) {
      rawXmlFail(loc, `invalid attribute name "${name}"`);
    }
    while (i < raw.length && /\s/.test(raw[i])) i++;
    if (raw[i] !== '=') {
      rawXmlFail(loc, `attribute "${name}" has no value`);
    }
    i++;
    while (i < raw.length && /\s/.test(raw[i])) i++;
    const quote = raw[i];
    if (quote !== '"' && quote !== "'") {
      rawXmlFail(loc, `attribute "${name}" must be quoted`);
    }
    const end = raw.indexOf(quote, i + 1);
    if (end === -1) {
      rawXmlFail(loc, `unterminated attribute "${name}"`);
    }
    i = end + 1;
  }
}

function validateRawBlockXml(raw, node) {
  const loc = locLabel(node.sourceLabel, node.line, node.col);
  const text = String(raw == null ? '' : raw).trim();
  if (!text) {
    throw new DslError(`${loc}: raw_xml content must not be empty`);
  }
  const findTagEnd = (start) => {
    let quote = null;
    for (let i = start + 1; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        return i;
      }
    }
    return -1;
  };
  const stack = [];
  let rootCount = 0;
  let i = 0;
  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt === -1) {
      if (stack.length === 0 && text.slice(i).trim() !== '') {
        rawXmlFail(loc, 'unexpected text outside <block>');
      }
      break;
    }
    if (stack.length === 0 && text.slice(i, lt).trim() !== '') {
      rawXmlFail(loc, 'unexpected text outside <block>');
    }
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end === -1) rawXmlFail(loc, 'unterminated comment');
      i = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      if (end === -1) rawXmlFail(loc, 'unterminated CDATA section');
      i = end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      if (end === -1) rawXmlFail(loc, 'unterminated processing instruction');
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const end = findTagEnd(lt);
      if (end === -1) rawXmlFail(loc, 'unterminated declaration');
      i = end + 1;
      continue;
    }
    if (text.startsWith('</', lt)) {
      const end = text.indexOf('>', lt + 2);
      if (end === -1) rawXmlFail(loc, 'unterminated closing tag');
      const name = text.slice(lt + 2, end).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(name)) {
        rawXmlFail(loc, `invalid closing tag </${name}>`);
      }
      const open = stack.pop();
      if (!open) rawXmlFail(loc, `unexpected closing tag </${name}>`);
      if (open !== name) {
        rawXmlFail(loc, `mismatched closing tag </${name}> for <${open}>`);
      }
      i = end + 1;
      continue;
    }
    const end = findTagEnd(lt);
    if (end === -1) rawXmlFail(loc, 'unterminated tag');
    let body = text.slice(lt + 1, end).trim();
    if (!body) rawXmlFail(loc, 'empty tag');
    let selfClosing = false;
    if (body.endsWith('/')) {
      selfClosing = true;
      body = body.slice(0, -1).trim();
    }
    const nameMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)/.exec(body);
    if (!nameMatch) rawXmlFail(loc, 'invalid tag name');
    const name = nameMatch[1];
    validateRawTagAttributes(body.slice(nameMatch[0].length), loc);
    if (stack.length === 0) {
      rootCount++;
      if (rootCount > 1) rawXmlFail(loc, 'multiple root elements');
      if (name !== 'block') {
        rawXmlFail(loc, `root element must be <block>, found <${name}>`);
      }
    }
    if (!selfClosing) stack.push(name);
    i = end + 1;
  }
  if (stack.length > 0) {
    rawXmlFail(loc, `unclosed <${stack[stack.length - 1]}>`);
  }
  if (rootCount === 0) rawXmlFail(loc, 'missing root element');
  if (rootCount > 1) rawXmlFail(loc, 'multiple root elements');
}

function serializeRawNode(node, level) {
  const pad = '  '.repeat(level);
  const raw = node.xml;
  const loc = locLabel(node.sourceLabel, node.line, node.col);
  if (!raw) {
    throw new DslError(`${loc}: raw_xml content must not be empty`);
  }
  if (node.next) {
    const selfClosing = /^<block\b([\s\S]*?)\/>\s*$/.exec(raw);
    if (selfClosing) {
      if (node.validateRoot) validateRawBlockXml(raw, node);
      const slash = raw.lastIndexOf('/>');
      const before = raw.slice(0, slash).replace(/\s+$/, '');
      const indentedBefore = before
        .split('\n')
        .map((line) => pad + line)
        .join('\n');
      const innerPad = pad + '  ';
      const nextXml = serializeXmlNode(node.next, level + 2);
      return (
        `${indentedBefore}>\n${innerPad}<next>\n${nextXml}\n${innerPad}</next>\n${pad}</block>`
      );
    }
    const closeIdx = raw.lastIndexOf('</block>');
    if (closeIdx === -1) {
      throw new DslError(
        `${loc}: raw_xml must be a <block> element when followed by another statement`
      );
    }
    if (node.validateRoot) validateRawBlockXml(raw, node);
    const before = raw.slice(0, closeIdx).replace(/\s+$/, '');
    const after = raw.slice(closeIdx);
    const indentedBefore = before
      .split('\n')
      .map((line) => pad + line)
      .join('\n');
    const innerPad = pad + '  ';
    const nextXml = serializeXmlNode(node.next, level + 2);
    return (
      `${indentedBefore}\n${innerPad}<next>\n${nextXml}\n${innerPad}</next>\n${pad}${after}`
    );
  }
  if (node.validateRoot) validateRawBlockXml(raw, node);
  return raw
    .split('\n')
    .map((line) => pad + line)
    .join('\n');
}

function renderBkyXml(topNodes) {
  if (!topNodes || topNodes.length === 0) {
    return `<xml xmlns="${BLOCKLY_NS}"></xml>\n`;
  }
  const inner = topNodes.map((node) => serializeXmlNode(node, 1)).join('\n');
  return `<xml xmlns="${BLOCKLY_NS}">\n${inner}\n</xml>\n`;
}

// ---------------------------------------------------------------------------
// Block emission
// ---------------------------------------------------------------------------

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isTextExpression(node) {
  if (!node) {
    return false;
  }
  if (node.kind === 'literal' && node.lit === 'string') {
    return true;
  }
  if (node.kind === 'prop' && node.property === 'Text') {
    return true;
  }
  if (node.kind === 'join') {
    return true;
  }
  if (node.kind === 'binary' && node.op === '..') {
    return true;
  }
  return false;
}

function analyzeProcedure(proc, failAt) {
  const params = proc.params || [];
  const seen = new Set();
  for (const param of params) {
    if (seen.has(param)) {
      failAt(proc, `Duplicate parameter name "${param}" on procedure "${proc.name}"`);
    }
    seen.add(param);
  }
  if (proc.arrowExpr) {
    return { isReturn: true, returnExpr: proc.arrowExpr, body: [] };
  }
  const body = proc.body || [];
  const nested = [];
  const topReturns = [];
  function scan(stmts, depth) {
    stmts.forEach((stmt, index) => {
      if (stmt.kind === 'return') {
        if (depth === 0) {
          topReturns.push({ stmt, index });
        } else {
          nested.push(stmt);
        }
      } else if (stmt.kind === 'if') {
        for (const branch of stmt.branches) {
          scan(branch.body, depth + 1);
        }
        if (stmt.elseBody) {
          scan(stmt.elseBody, depth + 1);
        }
      } else if (stmt.kind === 'foreach' || stmt.kind === 'fordict' || stmt.kind === 'while') {
        scan(stmt.body, depth + 1);
      } else if (stmt.kind === 'forrange') {
        scan(stmt.body, depth + 1);
      }
    });
  }
  scan(body, 0);
  if (nested.length > 0) {
    failAt(
      nested[0],
      `return inside control flow is not supported; place return as the final statement of procedure "${proc.name}"`
    );
  }
  if (topReturns.length > 1 || (topReturns.length === 1 && topReturns[0].index !== body.length - 1)) {
    const bad = topReturns.find((item) => item.index !== body.length - 1) || topReturns[1];
    failAt(
      bad.stmt,
      `return must be the final statement of procedure "${proc.name}"`
    );
  }
  const finalReturn = topReturns.length === 1 ? topReturns[0].stmt : null;
  return {
    isReturn: Boolean(finalReturn),
    returnExpr: finalReturn ? finalReturn.expr : null,
    body: finalReturn ? body.slice(0, -1) : body,
  };
}

function emitBlocks(merged, uiInfo, registry, context) {
  const { labelFor, label } = context;
  const sourceLinesByFile = new Map();
  for (const module of merged.modules || []) {
    if (module && module.file && module.ast && Array.isArray(module.ast.sourceLines)) {
      sourceLinesByFile.set(module.file, module.ast.sourceLines);
    }
  }

  const globalNames = new Map();
  for (const decl of merged.declOrder) {
    if (decl.kind === 'global') {
      globalNames.set(decl.name, decl);
    }
  }
  const procMap = new Map();
  for (const decl of merged.declOrder) {
    if (decl.kind === 'proc') {
      procMap.set(decl.name, decl);
    }
  }
  const procMeta = new Map();
  for (const [name, proc] of procMap) {
    const meta = analyzeProcedure(proc, (node, message) =>
      fail(declLabel(node), node.line, node.col, message)
    );
    procMeta.set(name, meta);
  }
  let procParamTypes = new Map();

  let idCounter = 0;
  const nextId = (type) => {
    idCounter++;
    const safe = String(type || 'block').replace(/[^A-Za-z0-9_]/g, '_');
    return `${safe}_${idCounter}`;
  };

  function declLabel(node) {
    return (node && node.fileLabel) || label;
  }

  function nodeLabel(node) {
    if (node && node.fileLabel) {
      return node.fileLabel;
    }
    return label;
  }

  function err(node, message) {
    const line = node && node.line;
    const lines = node && node.file ? sourceLinesByFile.get(node.file) : null;
    let contextLine = '';
    if (lines && line) {
      const text = String(lines[line - 1] || '').trim();
      if (text) {
        contextLine = `\n  ${line} | ${text.slice(0, 160)}`;
      }
    }
    fail(nodeLabel(node), line, node && node.col, `${message}${contextLine}`);
  }

  function scopeVariableNames(scopes) {
    const names = new Set();
    for (const scope of scopes || []) {
      if (scope && typeof scope.keys === 'function') {
        for (const name of scope.keys()) {
          names.add(name);
        }
      }
    }
    return [...names];
  }

  function validateLocalName(name, node) {
    if (RESERVED_LOCAL_NAMES.has(name)) {
      err(
        node,
        `Local variable name "${name}" is reserved (it conflicts with a builtin function or DSL keyword)`
      );
    }
  }

  function validateLocalDeclarations(stmts, scopes) {
    const seen = new Map();
    const ownerFrame = scopes.length > 0 ? scopes[scopes.length - 1] : null;
    for (const stmt of stmts || []) {
      if (!stmt || stmt.kind !== 'local') {
        continue;
      }
      validateLocalName(stmt.name, stmt);
      if (seen.has(stmt.name)) {
        err(stmt, `Duplicate local variable "${stmt.name}" in the same scope`);
      }
      seen.set(stmt.name, stmt);
      if (ownerFrame && ownerFrame.has(stmt.name)) {
        err(
          stmt,
          `Local variable "${stmt.name}" conflicts with a parameter or loop variable in the same scope`
        );
      }
    }
  }

  function scopeEntry(ref, type = 'any') {
    return { ref, type };
  }

  function lookupVar(name, scopes) {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) {
        const entry = scopes[i].get(name);
        if (entry && typeof entry === 'object') {
          return { ref: entry.ref, local: true, type: entry.type || 'any' };
        }
        return { ref: entry, local: true, type: 'any' };
      }
    }
    if (globalNames.has(name)) {
      return { ref: `global ${name}`, local: false };
    }
    return null;
  }

  function resolveVar(name, scopes, node) {
    const found = lookupVar(name, scopes);
    if (found) {
      return found.ref;
    }
    err(
      node,
      `Unknown variable "${name}" (declare it with top-level "var ${name} = ..." or use a parameter)` +
        suggestionSuffix(name, [
          ...scopeVariableNames(scopes),
          ...globalNames.keys(),
        ])
    );
  }

  function findComponent(name, node) {
    const info = uiInfo.componentInfo.get(name);
    if (!info) {
      err(
        node,
        `Unknown component "${name}" (declare it in the screen UI tree before using it in blocks)` +
          suggestionSuffix(name, uiInfo.componentInfo.keys())
      );
    }
    return info;
  }

  function findBlockProperty(info, property, mode, node) {
    const descriptor = info.descriptor;
    const prop = (descriptor.blockProperties || []).find((p) => p && p.name === property);
    if (!prop) {
      err(
        node,
        `Unknown property "${property}" on component "${info.name}" (type ${info.type}). Run "ai2cli describe ${info.type}" to list properties` +
          suggestionSuffix(
            property,
            (descriptor.blockProperties || []).map((item) => item && item.name).filter(Boolean)
          )
      );
    }
    const rw = prop.rw || 'read-write';
    if (mode === 'get' && !(rw === 'read-write' || rw === 'read-only')) {
      err(
        node,
        `Property "${property}" on "${info.name}" is not readable in blocks (rw=${rw})`
      );
    }
    if (mode === 'set' && !(rw === 'read-write' || rw === 'write-only')) {
      err(
        node,
        `Property "${property}" on "${info.name}" is not writable in blocks (rw=${rw})`
      );
    }
    return prop;
  }

  function findEvent(info, eventName, node) {
    const event = (info.descriptor.events || []).find((e) => e && e.name === eventName);
    if (!event) {
      err(
        node,
        `Unknown event "${eventName}" on component "${info.name}" (type ${info.type}). Run "ai2cli describe ${info.type}" to list events` +
          suggestionSuffix(
            eventName,
            (info.descriptor.events || []).map((item) => item && item.name).filter(Boolean)
          )
      );
    }
    return event;
  }

  function findMethod(info, methodName, node) {
    const method = (info.descriptor.methods || []).find((m) => m && m.name === methodName);
    if (!method) {
      err(
        node,
        `Unknown method "${methodName}" on component "${info.name}" (type ${info.type}). Run "ai2cli describe ${info.type}" to list methods` +
          suggestionSuffix(
            methodName,
            (info.descriptor.methods || []).map((item) => item && item.name).filter(Boolean)
          )
      );
    }
    return method;
  }

  function methodReturns(method) {
    const returnType = String(method.returnType == null ? '' : method.returnType)
      .trim()
      .toLowerCase();
    return returnType !== '' && returnType !== 'void' && returnType !== 'none';
  }

  function checkArity(expected, actual, what, node) {
    if (expected !== actual) {
      err(node, `${what} expects ${expected} argument(s), got ${actual}`);
    }
  }

  function resolveMethodArgs(method, args, what, node) {
    const params = method.params || [];
    const hasNamed = (args || []).some((arg) => arg && arg.kind === 'namedArg');
    if (!hasNamed) {
      checkArity(params.length, (args || []).length, what, node);
      return args || [];
    }
    const result = new Array(params.length);
    const paramNames = params.map((param) => (param && param.name) || '').filter(Boolean);
    let sawNamed = false;
    let positionalCount = 0;
    (args || []).forEach((arg, index) => {
      if (arg && arg.kind === 'namedArg') {
        sawNamed = true;
        const paramIndex = params.findIndex(
          (param) => param && param.name === arg.name
        );
        if (paramIndex === -1) {
          err(
            arg,
            `Unknown argument "${arg.name}" for ${what} (expected: ${paramNames.join(
              ', '
            ) || 'no arguments'})` + suggestionSuffix(arg.name, paramNames)
          );
        }
        if (result[paramIndex]) {
          if (paramIndex < positionalCount) {
            err(
              arg,
              `Argument "${arg.name}" is already provided positionally for ${what}`
            );
          }
          err(arg, `Duplicate argument "${arg.name}" for ${what}`);
        }
        result[paramIndex] = arg.expr;
        return;
      }
      if (sawNamed) {
        err(
          arg,
          `Positional arguments cannot follow named arguments for ${what}; pass positional arguments first`
        );
      }
      if (index >= params.length) {
        checkArity(params.length, args.length, what, node);
      }
      result[index] = arg;
      positionalCount++;
    });
    const missing = paramNames.filter((_, index) => !result[index]);
    if (missing.length > 0) {
      err(node, `Missing required argument(s) for ${what}: ${missing.join(', ')}`);
    }
    return result;
  }

  function rejectNamedArgs(args, what, node) {
    const named = (args || []).find((arg) => arg && arg.kind === 'namedArg');
    if (named) {
      err(
        named,
        `Named arguments are only supported for component method calls; ${what} uses positional arguments`
      );
    }
  }

  function typeMatches(actual, expected) {
    return (
      !expected ||
      expected === 'any' ||
      !actual ||
      actual === 'any' ||
      actual === expected
    );
  }

  function checkExpressionType(node, expected, actual, messagePrefix) {
    if (typeMatches(actual, expected)) return;
    err(node, `${messagePrefix} expected type ${expected}, received ${actual}`);
  }

  function validateGlobalInitializer(decl) {
    if (!decl || !decl.typeAnnotation) return;
    checkExpressionType(
      decl.expr,
      decl.typeAnnotation,
      inferType(decl.expr, []),
      `Global "${decl.name}" initializer`
    );
  }

  function validateProcedureCall(proc, node, scopes) {
    const paramTypes = proc.paramTypes || [];
    for (let index = 0; index < paramTypes.length; index++) {
      const expected = paramTypes[index];
      if (!expected) continue;
      const arg = node.args && node.args[index];
      if (!arg) continue;
      const actual = inferType(arg, scopes);
      checkExpressionType(
        arg,
        expected,
        actual,
        `Procedure "${proc.name}" argument "${proc.params[index]}"`
      );
    }
  }

  function validateReturnType(proc, returnExpr, scopes) {
    if (!proc || !proc.returnType) return;
    checkExpressionType(
      returnExpr,
      proc.returnType,
      inferType(returnExpr, scopes),
      `Procedure "${proc.name}" return`
    );
  }

  function makeBlock(type, fields, values, mutation, statements) {
    return blockNode(type, {
      id: nextId(type),
      mutation: mutation ? mutationNode(mutation) : null,
      fields: fields || [],
      values: values || [],
      statements: statements || [],
    });
  }

  function localDeclarationMutation(name) {
    return mutationNode({}, [{ tag: 'localname', attrs: { name } }]);
  }

  function makeLocalStatementBlock(name, initBlock, stackBlocks) {
    return blockNode('local_declaration_statement', {
      id: nextId('local_declaration_statement'),
      mutation: localDeclarationMutation(name),
      fields: [{ name: 'VAR0', value: name }],
      values: [{ name: 'DECL0', block: initBlock }],
      statements: [{ name: 'STACK', blocks: stackBlocks }],
    });
  }

  function makeLocalExpressionBlock(name, initBlock, returnBlock) {
    return blockNode('local_declaration_expression', {
      id: nextId('local_declaration_expression'),
      mutation: localDeclarationMutation(name),
      fields: [{ name: 'VAR0', value: name }],
      values: [
        { name: 'DECL0', block: initBlock },
        { name: 'RETURN', block: returnBlock },
      ],
    });
  }

  function numberBlock(value) {
    return blockNode('math_number', {
      id: nextId('math_number'),
      fields: [{ name: 'NUM', value: String(value) }],
    });
  }

  function textBlock(value) {
    return blockNode('text', {
      id: nextId('text'),
      fields: [{ name: 'TEXT', value: String(value) }],
    });
  }

  function componentReferenceBlock(info) {
    return blockNode('component_component_block', {
      id: nextId('component_component_block'),
      mutation: mutationNode({
        component_type: info.type,
        instance_name: info.name,
      }),
      fields: [{ name: 'COMPONENT_SELECTOR', value: info.name }],
    });
  }

  function literalNumberValue(node) {
    if (!node) {
      return null;
    }
    if (node.kind === 'literal' && node.lit === 'number') {
      const n = Number(node.raw);
      return Number.isFinite(n) ? n : null;
    }
    if (node.kind === 'unary' && node.op === '-' && node.expr) {
      const inner = literalNumberValue(node.expr);
      return inner === null ? null : -inner;
    }
    return null;
  }

  function guardOneBasedIndex(node, what) {
    const value = literalNumberValue(node);
    if (value !== null && (!Number.isInteger(value) || value < 1)) {
      err(
        node,
        `${what} index ${value} is invalid: App Inventor list/string positions are 1-based integers (use 1 for the first item)`
      );
    }
  }

  function makeColorExprBlock(node) {
    const hex = node.hex ? String(node.hex).toUpperCase() : normalizeColorHex(node.value);
    if (!hex) {
      err(node, 'Invalid color literal');
    }
    const named = NAMED_COLOR_BLOCKS.get(hex);
    if (named) {
      return blockNode(named.type, {
        id: nextId(named.type),
        fields: [{ name: 'COLOR', value: named.field }],
      });
    }
    return numberBlock(argbHexToSignedInt(hex));
  }

  function makeColorMakeColorBlock(argBlocks) {
    const list = blockNode('lists_create_with', {
      id: nextId('lists_create_with'),
      mutation: mutationNode({ items: String(argBlocks.length) }),
      values: argBlocks.map((block, index) => ({ name: `ADD${index}`, block })),
    });
    return blockNode('color_make_color', {
      id: nextId('color_make_color'),
      values: [{ name: 'COLORLIST', block: list }],
    });
  }

  function propertyBlockType(descriptor, property) {
    const prop = (descriptor.blockProperties || []).find(
      (item) => item && item.name === property
    );
    return prop && prop.type;
  }

  function dimensionHelperValue(valueNode, scopes) {
    if (!valueNode) return null;
    if (
      valueNode.kind === 'var' &&
      (valueNode.name === 'fill' || valueNode.name === 'wrap')
    ) {
      if (lookupVar(valueNode.name, scopes) || uiInfo.componentInfo.has(valueNode.name)) {
        return null;
      }
      return valueNode.name === 'fill' ? -2 : -1;
    }
    if (
      valueNode.kind === 'call' &&
      valueNode.target === 'proc' &&
      valueNode.name === 'percent'
    ) {
      if (procMap.has('percent')) {
        return null;
      }
      const args = valueNode.args || [];
      if (args.length !== 1) {
        err(valueNode, `percent(P) expects 1 argument, got ${args.length}`);
      }
      const arg = args[0];
      const percentage = literalNumberValue(arg);
      if (
        arg.kind === 'namedArg' ||
        percentage === null ||
        !Number.isInteger(percentage) ||
        percentage < 0 ||
        percentage > 100
      ) {
        err(arg || valueNode, 'percent(P) requires an integer percentage from 0 to 100');
      }
      return -1000 - percentage;
    }
    return null;
  }

  function componentTypesMatch(actualType, expectedTypeName) {
    if (!expectedTypeName) return true;
    if (actualType === expectedTypeName) return true;
    if (
      (expectedTypeName === 'Form' || expectedTypeName === 'Screen') &&
      actualType === 'Form'
    ) {
      return true;
    }
    return false;
  }

  function componentOwner(descriptor) {
    return descriptor.name || descriptor.type || 'component';
  }

  function componentTypePhrase(expectedTypeName) {
    return expectedTypeName ? ` of type ${expectedTypeName}` : '';
  }

  function validateComponentInfo(info, expectedTypeName, property, descriptor, node) {
    if (info && !componentTypesMatch(info.type, expectedTypeName)) {
      err(
        node,
        `Property "${property}" on ${componentOwner(descriptor)} must reference a component of type ${expectedTypeName}, but "${info.name}" is type ${info.type}`
      );
    }
    return info;
  }

  function resolveComponentNameReference(name, expectedTypeName, property, descriptor, node) {
    const owner = componentOwner(descriptor);
    if (!name) {
      err(
        node,
        `Property "${property}" on ${owner} requires a component name${componentTypePhrase(
          expectedTypeName
        )}`
      );
    }
    const info = uiInfo.componentInfo.get(name);
    if (!info) {
      err(
        node,
        `Property "${property}" on ${owner} references unknown component "${name}"${
          expectedTypeName ? ` (expected type ${expectedTypeName})` : ''
        }` + suggestionSuffix(name, uiInfo.componentInfo.keys())
      );
    }
    return validateComponentInfo(info, expectedTypeName, property, descriptor, node);
  }

  function emitComponentPropertyValue(
    descriptor,
    property,
    valueNode,
    scopes,
    node,
    expectedTypeName
  ) {
    if (valueNode.kind === 'literal' && valueNode.lit === 'string') {
      const info = resolveComponentNameReference(
        valueNode.value,
        expectedTypeName,
        property,
        descriptor,
        valueNode || node
      );
      return componentReferenceBlock(info);
    }
    if (valueNode.kind === 'var') {
      const lexical = lookupVar(valueNode.name, scopes);
      if (!lexical) {
        const info = uiInfo.componentInfo.get(valueNode.name);
        if (info) {
          validateComponentInfo(
            info,
            expectedTypeName,
            property,
            descriptor,
            valueNode || node
          );
          return componentReferenceBlock(info);
        }
      }
    }
    const actual = inferType(valueNode, scopes);
    if (actual !== 'component' && actual !== 'any') {
      err(
        valueNode || node,
        `Property "${property}" on ${componentOwner(
          descriptor
        )} expects a component reference${componentTypePhrase(
          expectedTypeName
        )}, received ${actual}`
      );
    }
    return emitExpr(valueNode, scopes);
  }

  function emitPropertyValue(descriptor, property, valueNode, scopes, node) {
    const colorProperty = isColorProperty(descriptor, property);
    const blockType = propertyBlockType(descriptor, property);
    const componentRef = componentReferenceInfo(descriptor, property);
    if (property === 'Width' || property === 'Height') {
      const helperValue = dimensionHelperValue(valueNode, scopes);
      if (helperValue !== null) {
        const dimensionError = dimensionValueError(property, helperValue);
        if (dimensionError) {
          err(valueNode || node, dimensionError);
        }
        return numberBlock(helperValue);
      }
    }
    if (colorProperty && valueNode.kind === 'literal' && valueNode.lit === 'string') {
      const hex = parseColorString(valueNode.value);
      if (!hex) {
        err(
          valueNode || node,
          `Property "${property}" expects a color value (use #RRGGBB, #AARRGGBB, &HAARRGGBB, rgb(...), or a numeric ARGB value)`
        );
      }
      return makeColorExprBlock({
        kind: 'color',
        hex,
        line: valueNode.line,
        col: valueNode.col,
      });
    }
    if (blockType === 'boolean' && valueNode.kind === 'literal' && valueNode.lit === 'string') {
      const normalized = String(valueNode.value).trim().toLowerCase();
      if (normalized === 'true' || normalized === 'false') {
        return blockNode('logic_boolean', {
          id: nextId('logic_boolean'),
          fields: [{ name: 'BOOL', value: normalized === 'true' ? 'TRUE' : 'FALSE' }],
        });
      }
      err(valueNode || node, `Property "${property}" expects a boolean value (true or false)`);
    }
    if (
      blockType === 'number' &&
      !colorProperty &&
      valueNode.kind === 'literal' &&
      valueNode.lit === 'string'
    ) {
      const raw = String(valueNode.value).trim();
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
        if (property === 'Width' || property === 'Height') {
          const dimensionError = dimensionValueError(property, Number(raw));
          if (dimensionError) {
            err(valueNode || node, dimensionError);
          }
        }
        return blockNode('math_number', {
          id: nextId('math_number'),
          fields: [{ name: 'NUM', value: raw }],
        });
      }
      err(valueNode || node, `Property "${property}" expects a numeric value`);
    }
    if (componentRef.isComponent) {
      return emitComponentPropertyValue(
        descriptor,
        property,
        valueNode,
        scopes,
        node,
        componentRef.expectedTypeName
      );
    }
    if (
      !colorProperty &&
      (property === 'Width' || property === 'Height')
    ) {
      const numeric = literalNumberValue(valueNode);
      if (numeric !== null) {
        const dimensionError = dimensionValueError(property, numeric);
        if (dimensionError) {
          err(valueNode || node, dimensionError);
        }
      }
    }
    const actual = inferType(valueNode, scopes);
    if (colorProperty) {
      if (actual !== 'any' && actual !== 'number') {
        err(
          valueNode || node,
          `Property "${property}" expects a color value, not ${actual}`
        );
      }
    } else if (blockType === 'boolean') {
      if (actual !== 'any' && actual !== 'boolean') {
        err(
          valueNode || node,
          `Property "${property}" expects a boolean value (true or false), received ${actual}`
        );
      }
    } else if (blockType === 'number') {
      if (actual !== 'any' && actual !== 'number') {
        err(
          valueNode || node,
          `Property "${property}" expects a numeric value, received ${actual}`
        );
      }
    } else if (blockType === 'text') {
      // App Inventor coerces numbers to text (and existing screens rely on it),
      // but booleans, lists, dictionaries, and component references are wrong.
      if (!typeMatches(actual, 'text') && actual !== 'number') {
        err(
          valueNode || node,
          `Property "${property}" expects a text value, received ${actual}`
        );
      }
    }
    return emitExpr(valueNode, scopes);
  }

  function makeComponentSet(info, property, valueNode) {
    return blockNode('component_set_get', {
      id: nextId('component_set_get'),
      mutation: mutationNode({
        component_type: info.type,
        set_or_get: 'set',
        property_name: property,
        is_generic: 'false',
        instance_name: info.name,
      }),
      fields: [
        { name: 'COMPONENT_SELECTOR', value: info.name },
        { name: 'PROP', value: property },
      ],
      values: [{ name: 'VALUE', block: valueNode }],
    });
  }

  function makeComponentGet(info, property) {
    return blockNode('component_set_get', {
      id: nextId('component_set_get'),
      mutation: mutationNode({
        component_type: info.type,
        set_or_get: 'get',
        property_name: property,
        is_generic: 'false',
        instance_name: info.name,
      }),
      fields: [
        { name: 'COMPONENT_SELECTOR', value: info.name },
        { name: 'PROP', value: property },
      ],
    });
  }

  function makeComponentMethod(info, method, argsNodes, isExpressionCall) {
    const values = argsNodes.map((block, index) => ({ name: `ARG${index}`, block }));
    return blockNode('component_method', {
      id: nextId('component_method'),
      mutation: mutationNode({
        component_type: info.type,
        is_generic: 'false',
        instance_name: info.name,
        method_name: method.name,
      }),
      fields: [{ name: 'COMPONENT_SELECTOR', value: info.name }],
      values,
    });
  }

  function makeProcCall(proc, argsNodes, returns) {
    const meta = procMeta.get(proc.name);
    const mutation = mutationNode(
      { name: proc.name },
      (proc.params || []).map((param) => ({ tag: 'arg', attrs: { name: param } }))
    );
    return blockNode(returns ? 'procedures_callreturn' : 'procedures_callnoreturn', {
      id: nextId(returns ? 'call' : 'call'),
      mutation,
      fields: [{ name: 'PROCNAME', value: proc.name }],
      values: argsNodes.map((block, index) => ({ name: `ARG${index}`, block })),
    });
  }

  const {
    emitBuiltinValue,
    emitBuiltinStatement,
    emitDictValue,
    emitDictStatement,
    emitDictMethodCall,
  } = createBuiltins({
    makeBlock,
    emitExpr,
    inferType,
    checkArity,
    err,
    guardOneBasedIndex,
    makeColorMakeColorBlock,
    textBlock,
    wrapEvalButIgnore,
    registry,
    procMap,
  });

  function normalizeTypeName(type) {
    const s = String(type || '').trim().toLowerCase();
    if (!s) return 'any';
    if (s === 'text' || s === 'string' || s === 'textarea') return 'text';
    if (
      s === 'number' ||
      s === 'integer' ||
      s === 'float' ||
      s === 'long' ||
      s === 'double' ||
      s.includes('integer') ||
      s.includes('float') ||
      s.includes('number')
    ) {
      return 'number';
    }
    if (s === 'boolean') return 'boolean';
    if (s === 'list') return 'list';
    if (s === 'dictionary' || s === 'dict') return 'dict';
    if (s === 'component' || s.startsWith('component:')) return 'component';
    return 'any';
  }

  function inferPropType(node) {
    try {
      let descriptor = null;
      if (node.genericType) {
        descriptor = registry.components.get(node.genericType);
      } else if (node.component) {
        const info = uiInfo.componentInfo.get(node.component);
        descriptor = info && info.descriptor;
      }
      if (descriptor) {
        const prop = (descriptor.blockProperties || []).find((p) => p && p.name === node.property);
        if (prop) return normalizeTypeName(prop.type);
      }
    } catch (_) {
      // Fall through to any.
    }
    return node.property === 'Text' ? 'text' : 'any';
  }

  function inferGlobalType(name, seen) {
    if (seen.has(name)) return 'any';
    seen.add(name);
    const decl = globalNames.get(name);
    if (decl && decl.typeAnnotation) {
      return decl.typeAnnotation;
    }
    return decl ? inferType(decl.expr, [], seen) : 'any';
  }

  function inferCallReturnType(node, scopes, seen) {
    if (node.kind === 'memberCall') {
      if (node.member === 'keys' || node.member === 'values') return 'list';
      if (node.member === 'hasKey') return 'boolean';
      if (node.member === 'copy') return 'dict';
      if (node.member === 'size') return 'number';
      return 'any';
    }
    if (node.kind === 'call' && node.target === 'component') {
      let descriptor = null;
      if (node.genericType) {
        descriptor = registry.components.get(node.genericType);
      } else {
        const info = uiInfo.componentInfo.get(node.component);
        descriptor = info && info.descriptor;
      }
      if (descriptor) {
        const method = (descriptor.methods || []).find((m) => m && m.name === node.method);
        if (method) return normalizeTypeName(method.returnType);
      }
      return 'any';
    }
    if (node.kind === 'call' && node.target === 'proc') {
      if (node.name === 'reverse') {
        const argType =
          node.args && node.args.length > 0
            ? inferType(node.args[0], scopes, seen)
            : 'any';
        if (argType === 'list') return 'list';
        if (argType === 'text') return 'text';
        return 'any';
      }
      const fixed = {
        length: 'number',
        textLength: 'number',
        listLength: 'number',
        isEmpty: 'boolean',
        textIsEmpty: 'boolean',
        listIsEmpty: 'boolean',
        isInList: 'boolean',
        isString: 'boolean',
        contains: 'boolean',
        containsAny: 'boolean',
        containsAll: 'boolean',
        startsAt: 'number',
        isNumber: 'boolean',
        split: 'list',
        splitAtFirst: 'list',
        splitAtAny: 'list',
        splitAtFirstOfAny: 'list',
        splitAtSpaces: 'list',
        copyList: 'list',
        upcase: 'text',
        downcase: 'text',
        titlecase: 'text',
        trim: 'text',
        replaceAll: 'text',
        segment: 'text',
        listToCsvRow: 'text',
        listToCsvTable: 'text',
        toCsvRow: 'text',
        toCsvTable: 'text',
        listFromCsvRow: 'list',
        listFromCsvTable: 'list',
        fromCsvRow: 'list',
        fromCsvTable: 'list',
        getPlainStartText: 'text',
        formatDecimal: 'number',
        randomFloat: 'number',
        randomInt: 'number',
        atan2: 'number',
        min: 'number',
        max: 'number',
        modulo: 'number',
        remainder: 'number',
        quotient: 'number',
        rgb: 'number',
        rgba: 'number',
        sqrt: 'number',
        abs: 'number',
        round: 'number',
        floor: 'number',
        ceil: 'number',
        ceiling: 'number',
        ln: 'number',
        log: 'number',
        exp: 'number',
        sin: 'number',
        cos: 'number',
        tan: 'number',
        asin: 'number',
        acos: 'number',
        atan: 'number',
        getStartValue: 'any',
        pickRandom: 'any',
        randomItem: 'any',
        positionIn: 'number',
        indexInList: 'number',
        isList: 'boolean',
        sortList: 'list',
        sort: 'list',
        butFirst: 'list',
        butLast: 'list',
        sliceList: 'list',
        slice: 'list',
        lookupInPairs: 'any',
        joinWithSeparator: 'text',
        mapList: 'list',
        listMap: 'list',
        filterList: 'list',
        listFilter: 'list',
        reduceList: 'any',
        listReduce: 'any',
        sortListBy: 'list',
        sortListKey: 'list',
        minListBy: 'any',
        maxListBy: 'any',
        alistToDict: 'dict',
        pairsToDict: 'dict',
        dictToAlist: 'list',
        isDict: 'boolean',
        recursiveLookup: 'any',
        walkTree: 'list',
        walkAll: 'any',
        multilineText: 'text',
        replaceMappings: 'text',
        obfuscatedText: 'text',
        bitAnd: 'number',
        bitOr: 'number',
        bitXor: 'number',
        radiansToDegrees: 'number',
        degreesToRadians: 'number',
        decToHex: 'text',
        hexToDec: 'text',
        decToBin: 'text',
        binToDec: 'text',
        numberFromRadix: 'number',
        numberRadix: 'number',
        modeOfList: 'list',
        average: 'number',
        geometricMean: 'number',
        standardDeviation: 'number',
        standardError: 'number',
        splitColor: 'list',
        choose: 'any',
        allComponents: 'list',
        everyComponent: 'list',
        procedureRef: 'any',
        procedureReference: 'any',
      };
      if (Object.prototype.hasOwnProperty.call(fixed, node.name)) {
        return fixed[node.name];
      }
      const proc = procMap.get(node.name);
      if (proc) {
        if (proc.returnType) {
          return proc.returnType;
        }
        const meta = procMeta.get(node.name);
        if (meta && meta.isReturn) {
          const callKey = `proc:${node.name}`;
          if (seen.has(callKey)) return 'any';
          seen.add(callKey);
          try {
            const paramScope = new Map(
              (proc.params || []).map((param, index) => {
                const arg = node.args && node.args[index];
                const type = arg ? inferType(arg, scopes, seen) : 'any';
                return [param, scopeEntry(param, type)];
              })
            );
            return inferType(meta.returnExpr, [paramScope], seen);
          } finally {
            seen.delete(callKey);
          }
        }
      }
      return 'any';
    }
    return 'any';
  }

  function inferType(node, scopes = [], seen = new Set()) {
    if (!node) return 'any';
    switch (node.kind) {
      case 'literal':
        if (node.lit === 'string') return 'text';
        if (node.lit === 'number') return 'number';
        return 'boolean';
      case 'list':
        return 'list';
      case 'dict':
        return 'dict';
      case 'color':
      case 'rgbColor':
        return 'number';
      case 'join':
        return 'text';
      case 'unary':
        return node.op === 'not' ? 'boolean' : 'number';
      case 'binary': {
        if (node.op === '..') return 'text';
        if (['==', '!=', '<', '<=', '>', '>=', 'and', 'or'].includes(node.op)) return 'boolean';
        return 'number';
      }
      case 'prop':
        return inferPropType(node);
      case 'var': {
        const found = lookupVar(node.name, scopes);
        if (found && found.local) {
          return found.type || 'any';
        }
        if (found && globalNames.has(node.name)) {
          return inferGlobalType(node.name, seen);
        }
        if (uiInfo.componentInfo.has(node.name)) {
          return 'component';
        }
        return 'any';
      }
      case 'let': {
        const initType = inferType(node.init, scopes, seen);
        const frame = new Map([[node.name, scopeEntry(node.name, initType)]]);
        return inferType(node.body, scopes.concat([frame]), seen);
      }
      case 'call':
      case 'memberCall':
        return inferCallReturnType(node, scopes, seen);
      case 'index': {
        const targetType = inferType(node.target, scopes, seen);
        if (targetType === 'text') return 'text';
        return 'any';
      }
      default:
        return 'any';
    }
  }

  function isLikelyText(node, scopes) {
    if (isTextExpression(node)) return true;
    return inferType(node, scopes) === 'text';
  }

  function genericComponentDescriptor(typeName, node) {
    const descriptor = registry.components.get(typeName);
    if (!descriptor) {
      err(
        node,
        `Unknown component type "${typeName}" (see "ai2cli describe" for available components)` +
          suggestionSuffix(typeName, registry.components.keys())
      );
    }
    return descriptor;
  }

  function findGenericEvent(descriptor, typeName, eventName, node) {
    const event = (descriptor.events || []).find((e) => e && e.name === eventName);
    if (!event) {
      err(
        node,
        `Unknown event "${eventName}" on component type "${typeName}". Run "ai2cli describe ${typeName}" to list events` +
          suggestionSuffix(
            eventName,
            (descriptor.events || []).map((item) => item && item.name).filter(Boolean)
          )
      );
    }
    return event;
  }

  function eventDefaultDescriptors(decl) {
    if (decl.generic) {
      const descriptor = registry.components.get(decl.componentType);
      const event =
        descriptor && (descriptor.events || []).find((e) => e && e.name === decl.event);
      return {
        event,
        params: [
          { name: 'component', type: 'component' },
          { name: 'notAlreadyHandled', type: 'boolean' },
          ...((event && event.params) || []),
        ],
      };
    }
    const info = uiInfo.componentInfo.get(decl.component);
    const event =
      info && (info.descriptor.events || []).find((e) => e && e.name === decl.event);
    return { event, params: (event && event.params) || [] };
  }

  function makeEventScope(decl) {
    const { event, params } = eventDefaultDescriptors(decl);
    const defaultParams = params.map((p) => (p && p.name) || '');
    const names = decl.params !== null ? decl.params : defaultParams;
    return new Map(
      names.map((name, index) => [
        name,
        scopeEntry(
          defaultParams[index] || name,
          normalizeTypeName(
            params[index] && params[index].type
          )
        ),
      ])
    );
  }

  function walkExprForCalls(node, scopes, onCall) {
    if (!node || typeof node !== 'object') return;
    switch (node.kind) {
      case 'list':
        for (const item of node.items || []) walkExprForCalls(item, scopes, onCall);
        return;
      case 'dict':
        for (const entry of node.entries || []) {
          walkExprForCalls(entry.key, scopes, onCall);
          walkExprForCalls(entry.value, scopes, onCall);
        }
        return;
      case 'index':
        walkExprForCalls(node.target, scopes, onCall);
        walkExprForCalls(node.index, scopes, onCall);
        return;
      case 'unary':
        walkExprForCalls(node.expr, scopes, onCall);
        return;
      case 'binary':
        walkExprForCalls(node.left, scopes, onCall);
        walkExprForCalls(node.right, scopes, onCall);
        return;
      case 'let': {
        walkExprForCalls(node.init, scopes, onCall);
        const initType = inferType(node.init, scopes, new Set());
        const frame = new Map([[node.name, scopeEntry(node.name, initType)]]);
        walkExprForCalls(node.body, scopes.concat([frame]), onCall);
        return;
      }
      case 'join':
        for (const arg of node.args || []) walkExprForCalls(arg, scopes, onCall);
        return;
      case 'rgbColor':
        for (const arg of node.args || []) walkExprForCalls(arg, scopes, onCall);
        return;
      case 'memberCall':
        walkExprForCalls(node.object, scopes, onCall);
        for (const arg of node.args || []) walkExprForCalls(arg, scopes, onCall);
        return;
      case 'member':
        walkExprForCalls(node.object, scopes, onCall);
        return;
      case 'prop':
        if (node.genericType) walkExprForCalls(node.componentExpr, scopes, onCall);
        return;
      case 'anyComponent':
        walkExprForCalls(node.instance, scopes, onCall);
        return;
      case 'call':
        if (node.target === 'proc') onCall(node, scopes);
        if (node.genericType) walkExprForCalls(node.componentExpr, scopes, onCall);
        for (const arg of node.args || []) walkExprForCalls(arg, scopes, onCall);
        return;
      case 'namedArg':
        walkExprForCalls(node.expr, scopes, onCall);
        return;
      default:
        return;
    }
  }

  function walkStmtListForCalls(stmts, scopes, onCall) {
    for (let i = 0; i < (stmts || []).length; i++) {
      const stmt = stmts[i];
      if (stmt && stmt.kind === 'local') {
        walkExprForCalls(stmt.expr, scopes, onCall);
        const type = inferType(stmt.expr, scopes, new Set());
        const frame = new Map([[stmt.name, scopeEntry(stmt.name, type)]]);
        walkStmtListForCalls(stmts.slice(i + 1), scopes.concat([frame]), onCall);
        return;
      }
      walkStmtForCalls(stmt, scopes, onCall);
    }
  }

  function walkStmtForCalls(stmt, scopes, onCall) {
    if (!stmt || typeof stmt !== 'object') return;
    switch (stmt.kind) {
      case 'assign':
        walkExprForCalls(stmt.target, scopes, onCall);
        walkExprForCalls(stmt.value, scopes, onCall);
        return;
      case 'expr_stmt':
        walkExprForCalls(stmt.expr, scopes, onCall);
        return;
      case 'return':
        walkExprForCalls(stmt.expr, scopes, onCall);
        return;
      case 'if':
        for (const branch of stmt.branches || []) {
          walkExprForCalls(branch.cond, scopes, onCall);
          walkStmtListForCalls(branch.body, scopes, onCall);
        }
        walkStmtListForCalls(stmt.elseBody, scopes, onCall);
        return;
      case 'forrange': {
        walkExprForCalls(stmt.start, scopes, onCall);
        walkExprForCalls(stmt.end, scopes, onCall);
        if (stmt.step) walkExprForCalls(stmt.step, scopes, onCall);
        const inner = new Map([[stmt.item, scopeEntry(stmt.item, 'number')]]);
        const innerScopes = scopes.concat([inner]);
        walkStmtListForCalls(stmt.body, innerScopes, onCall);
        return;
      }
      case 'foreach': {
        walkExprForCalls(stmt.list, scopes, onCall);
        const inner = new Map([[stmt.item, scopeEntry(stmt.item, 'any')]]);
        const innerScopes = scopes.concat([inner]);
        walkStmtListForCalls(stmt.body, innerScopes, onCall);
        return;
      }
      case 'fordict': {
        walkExprForCalls(stmt.dict, scopes, onCall);
        const inner = new Map([
          [stmt.key, scopeEntry(stmt.key, 'any')],
          [stmt.value, scopeEntry(stmt.value, 'any')],
        ]);
        const innerScopes = scopes.concat([inner]);
        walkStmtListForCalls(stmt.body, innerScopes, onCall);
        return;
      }
      case 'while':
        walkExprForCalls(stmt.cond, scopes, onCall);
        walkStmtListForCalls(stmt.body, scopes, onCall);
        return;
      case 'local':
        walkExprForCalls(stmt.expr, scopes, onCall);
        return;
      default:
        return;
    }
  }

  function computeProcedureParamTypes() {
    let current = new Map();
    for (const [name, proc] of procMap) {
      current.set(
        name,
        (proc.params || []).map((_, index) => (proc.paramTypes && proc.paramTypes[index]) || 'any')
      );
    }
    for (let iteration = 0; iteration < 16; iteration++) {
      const callsByProc = new Map();
      const recordCall = (node, scopes) => {
        if (!procMap.has(node.name)) return;
        if (!callsByProc.has(node.name)) callsByProc.set(node.name, []);
        callsByProc.get(node.name).push({ args: node.args || [], scopes });
      };
      for (const decl of merged.declOrder) {
        if (decl.kind === 'global') {
          walkExprForCalls(decl.expr, [], recordCall);
        } else if (decl.kind === 'proc') {
          const paramTypes = current.get(decl.name) || [];
          const scope = new Map(
            (decl.params || []).map((param, index) => [
              param,
              scopeEntry(param, paramTypes[index] || 'any'),
            ])
          );
          if (decl.arrowExpr) {
            walkExprForCalls(decl.arrowExpr, [scope], recordCall);
          } else {
            walkStmtListForCalls(decl.body, [scope], recordCall);
          }
        } else if (decl.kind === 'event') {
          const scope = makeEventScope(decl);
          walkStmtListForCalls(decl.body, [scope], recordCall);
        }
      }
      const next = new Map();
      let changed = false;
      for (const [name, proc] of procMap) {
        const calls = callsByProc.get(name) || [];
        const types = (proc.params || []).map((param, index) => {
          const annotated = proc.paramTypes && proc.paramTypes[index];
          if (annotated) return annotated;
          const observed = new Set();
          for (const call of calls) {
            const arg = call.args[index];
            if (!arg) continue;
            const type = inferType(arg, call.scopes, new Set());
            if (type && type !== 'any') observed.add(type);
          }
          return observed.size === 1 ? [...observed][0] : 'any';
        });
        const previous = current.get(name) || [];
        if (types.some((type, index) => type !== previous[index])) changed = true;
        next.set(name, types);
      }
      current = next;
      if (!changed) break;
    }
    return current;
  }

  function makeGenericTypeInfo(typeName, node) {
    const descriptor = registry.components.get(typeName);
    if (!descriptor) {
      err(
        node,
        `Unknown component type "${typeName}" in "any ${typeName}(...)" (see "ai2cli describe" for available components)` +
          suggestionSuffix(typeName, registry.components.keys())
      );
    }
    return { name: `any ${typeName}`, type: typeName, descriptor };
  }

  function makeGenericComponentValue(typeName, instanceExpr, scopes, node) {
    if (instanceExpr.kind === 'var') {
      const lexical = lookupVar(instanceExpr.name, scopes);
      if (!lexical) {
        const compInfo = uiInfo.componentInfo.get(instanceExpr.name);
        if (compInfo) {
          if (compInfo.type !== typeName && compInfo.type !== 'Form') {
            err(node, `Component "${instanceExpr.name}" is type ${compInfo.type}, not ${typeName}`);
          }
          if (compInfo.type === 'Form' && typeName !== 'Form' && typeName !== 'Screen') {
            err(node, `Component "${instanceExpr.name}" is type Form, not ${typeName}`);
          }
          return componentReferenceBlock(compInfo);
        }
      }
    }
    return emitExpr(instanceExpr, scopes);
  }

  function makeGenericPropertyGet(typeName, descriptor, property, compBlock, node) {
    const info = { name: `any ${typeName}`, type: typeName, descriptor };
    findBlockProperty(info, property, 'get', node);
    return makeBlock(
      'component_set_get',
      [{ name: 'PROP', value: property }],
      [{ name: 'COMPONENT', block: compBlock }],
      {
        component_type: typeName,
        set_or_get: 'get',
        property_name: property,
        is_generic: 'true',
      }
    );
  }

  function makeGenericPropertySet(typeName, descriptor, property, compBlock, valueBlock, node) {
    const info = { name: `any ${typeName}`, type: typeName, descriptor };
    findBlockProperty(info, property, 'set', node);
    return makeBlock(
      'component_set_get',
      [{ name: 'PROP', value: property }],
      [
        { name: 'COMPONENT', block: compBlock },
        { name: 'VALUE', block: valueBlock },
      ],
      {
        component_type: typeName,
        set_or_get: 'set',
        property_name: property,
        is_generic: 'true',
      }
    );
  }

  function makeGenericMethodBlock(typeName, method, compBlock, argsNodes) {
    return blockNode('component_method', {
      id: nextId('component_method'),
      mutation: mutationNode({
        component_type: typeName,
        method_name: method.name,
        is_generic: 'true',
      }),
      fields: [],
      values: [
        { name: 'COMPONENT', block: compBlock },
        ...argsNodes.map((block, index) => ({ name: `ARG${index}`, block })),
      ],
    });
  }

  function wrapEvalButIgnore(valueBlock) {
    return makeBlock('controls_eval_but_ignore', [], [{ name: 'VALUE', block: valueBlock }]);
  }


  function emitCallValue(node, scopes) {
    if (node.target === 'component') {
      if (node.genericType) {
        const info = makeGenericTypeInfo(node.genericType, node);
        const method = findMethod(info, node.method, node);
        if (!methodReturns(method)) {
          err(
            node,
            `Method "${node.method}" on any ${node.genericType} does not return a value; call it as a statement`
          );
        }
        const resolvedArgs = resolveMethodArgs(
          method,
          node.args,
          `Method "${node.method}" on any ${node.genericType}`,
          node
        );
        const compBlock = makeGenericComponentValue(node.genericType, node.componentExpr, scopes, node);
        const argsNodes = resolvedArgs.map((arg) => emitExpr(arg, scopes));
        return makeGenericMethodBlock(node.genericType, method, compBlock, argsNodes);
      }
      const info = uiInfo.componentInfo.get(node.component);
      if (info) {
        const method = findMethod(info, node.method, node);
        if (!methodReturns(method)) {
          err(
            node,
            `Method "${node.method}" on "${info.name}" does not return a value; call it as a statement`
          );
        }
        const resolvedArgs = resolveMethodArgs(
          method,
          node.args,
          `Method "${node.method}" on "${info.name}"`,
          node
        );
        const argsNodes = resolvedArgs.map((arg) => emitExpr(arg, scopes));
        return makeComponentMethod(info, method, argsNodes, true);
      }
      if (DICT_VALUE_METHODS.has(node.method) || DICT_STATEMENT_METHODS.has(node.method)) {
        if (lookupVar(node.component, scopes)) {
          rejectNamedArgs(node.args, `Dictionary ".${node.method}"`, node);
          const varNode = {
            kind: 'var',
            name: node.component,
            line: node.line,
            col: node.col,
          };
          const objectBlock = emitExpr(varNode, scopes);
          return emitDictValue(node.method, objectBlock, node.args, node, scopes);
        }
      }
      err(
        node,
        `Unknown component "${node.component}" (declare it in the screen UI tree, or declare a variable for dictionary method calls)` +
          suggestionSuffix(node.component, [
            ...uiInfo.componentInfo.keys(),
            ...scopeVariableNames(scopes),
          ])
      );
    }
    const builtin = emitBuiltinValue(node.name, node.args, node, scopes);
    if (builtin) {
      return builtin;
    }
    const proc = procMap.get(node.name);
    if (!proc) {
      err(
        node,
        `Unknown procedure or builtin "${node.name}"` +
          suggestionSuffix(node.name, [...procMap.keys(), ...BUILTIN_NAMES])
      );
    }
    const meta = procMeta.get(node.name);
    if (!meta.isReturn) {
      err(node, `Procedure "${node.name}" does not return a value; call it as a statement`);
    }
    checkArity((proc.params || []).length, node.args.length, `Procedure "${proc.name}"`, node);
    validateProcedureCall(proc, node, scopes);
    return makeProcCall(proc, node.args.map((arg) => emitExpr(arg, scopes)), true);
  }

  function emitCallStatement(node, scopes) {
    if (node.kind === 'memberCall') {
      return emitDictMethodCall(node, scopes, true);
    }
    if (node.target === 'component') {
      if (node.genericType) {
        const info = makeGenericTypeInfo(node.genericType, node);
        const method = findMethod(info, node.method, node);
        const resolvedArgs = resolveMethodArgs(
          method,
          node.args,
          `Method "${node.method}" on any ${node.genericType}`,
          node
        );
        const compBlock = makeGenericComponentValue(node.genericType, node.componentExpr, scopes, node);
        const argsNodes = resolvedArgs.map((arg) => emitExpr(arg, scopes));
        const block = makeGenericMethodBlock(node.genericType, method, compBlock, argsNodes);
        return methodReturns(method) ? wrapEvalButIgnore(block) : block;
      }
      const info = uiInfo.componentInfo.get(node.component);
      if (info) {
        const method = findMethod(info, node.method, node);
        const resolvedArgs = resolveMethodArgs(
          method,
          node.args,
          `Method "${node.method}" on "${info.name}"`,
          node
        );
        const argsNodes = resolvedArgs.map((arg) => emitExpr(arg, scopes));
        const block = makeComponentMethod(info, method, argsNodes, false);
        return methodReturns(method) ? wrapEvalButIgnore(block) : block;
      }
      if (DICT_VALUE_METHODS.has(node.method) || DICT_STATEMENT_METHODS.has(node.method)) {
        if (lookupVar(node.component, scopes)) {
          rejectNamedArgs(node.args, `Dictionary ".${node.method}"`, node);
          const varNode = {
            kind: 'var',
            name: node.component,
            line: node.line,
            col: node.col,
          };
          const objectBlock = emitExpr(varNode, scopes);
          return emitDictStatement(node.method, objectBlock, node.args, node, scopes);
        }
      }
      err(
        node,
        `Unknown component "${node.component}" (declare it in the screen UI tree, or declare a variable for dictionary method calls)` +
          suggestionSuffix(node.component, [
            ...uiInfo.componentInfo.keys(),
            ...scopeVariableNames(scopes),
          ])
      );
    }
    const builtinStatement = emitBuiltinStatement(node.name, node.args, node, scopes);
    if (builtinStatement) {
      return builtinStatement;
    }
    if (STATEMENT_ONLY_BUILTINS.has(node.name)) {
      emitBuiltinStatement(node.name, node.args, node, scopes);
    }
    const builtinValue = emitBuiltinValue(node.name, node.args, node, scopes);
    if (builtinValue) {
      return wrapEvalButIgnore(builtinValue);
    }
    const proc = procMap.get(node.name);
    if (!proc) {
      err(
        node,
        `Unknown procedure or builtin "${node.name}"` +
          suggestionSuffix(node.name, [...procMap.keys(), ...BUILTIN_NAMES])
      );
    }
    const meta = procMeta.get(node.name);
    checkArity((proc.params || []).length, node.args.length, `Procedure "${proc.name}"`, node);
    validateProcedureCall(proc, node, scopes);
    const callBlock = makeProcCall(
      proc,
      node.args.map((arg) => emitExpr(arg, scopes)),
      Boolean(meta.isReturn)
    );
    return meta.isReturn ? wrapEvalButIgnore(callBlock) : callBlock;
  }

  function emitIndexExpression(node, scopes) {
    guardOneBasedIndex(node.index, 'List/string');
    const targetBlock = emitExpr(node.target, scopes);
    const indexBlock = emitExpr(node.index, scopes);
    if (inferType(node.target, scopes) === 'text') {
      return makeBlock('text_segment', [], [
        { name: 'TEXT', block: targetBlock },
        { name: 'START', block: indexBlock },
        { name: 'LENGTH', block: numberBlock('1') },
      ]);
    }
    return makeBlock('lists_select_item', [], [
      { name: 'LIST', block: targetBlock },
      { name: 'NUM', block: indexBlock },
    ]);
  }

  function emitExpr(node, scopes) {
    switch (node.kind) {
      case 'literal':
        if (node.lit === 'number') {
          return blockNode('math_number', {
            id: nextId('math_number'),
            fields: [{ name: 'NUM', value: node.raw }],
          });
        }
        if (node.lit === 'string') {
          return blockNode('text', {
            id: nextId('text'),
            fields: [{ name: 'TEXT', value: node.value }],
          });
        }
        return blockNode('logic_boolean', {
          id: nextId('logic_boolean'),
          fields: [{ name: 'BOOL', value: node.value ? 'TRUE' : 'FALSE' }],
        });
      case 'color':
        return makeColorExprBlock(node);
      case 'rgbColor': {
        const argBlocks = node.args.map((arg) => emitExpr(arg, scopes));
        return makeColorMakeColorBlock(argBlocks);
      }
      case 'var': {
        const found = lookupVar(node.name, scopes);
        if (found) {
          return blockNode('lexical_variable_get', {
            id: nextId('lexical_variable_get'),
            fields: [{ name: 'VAR', value: found.ref }],
          });
        }
        const compInfo = uiInfo.componentInfo.get(node.name);
        if (compInfo) {
          return componentReferenceBlock(compInfo);
        }
        err(
          node,
          `Unknown variable or component "${node.name}" (declare a top-level "var ${node.name} = ..." or a component in the screen UI tree)` +
            suggestionSuffix(node.name, [
              ...scopeVariableNames(scopes),
              ...globalNames.keys(),
              ...uiInfo.componentInfo.keys(),
            ])
        );
        break;
      }
      case 'let': {
        validateLocalName(node.name, node);
        const initBlock = emitExpr(node.init, scopes);
        const type = inferType(node.init, scopes);
        const frame = new Map([[node.name, scopeEntry(node.name, type)]]);
        const returnBlock = emitExpr(node.body, scopes.concat([frame]));
        return makeLocalExpressionBlock(node.name, initBlock, returnBlock);
      }
      case 'prop': {
        if (node.genericType) {
          const info = makeGenericTypeInfo(node.genericType, node);
          const compBlock = makeGenericComponentValue(
            node.genericType,
            node.componentExpr,
            scopes,
            node
          );
          return makeGenericPropertyGet(info.type, info.descriptor, node.property, compBlock, node);
        }
        const info = findComponent(node.component, node);
        findBlockProperty(info, node.property, 'get', node);
        return makeComponentGet(info, node.property);
      }
      case 'join': {
        if (node.args.length === 0) {
          return blockNode('text', {
            id: nextId('text'),
            fields: [{ name: 'TEXT', value: '' }],
          });
        }
        const blocks = node.args.map((arg) => emitExpr(arg, scopes));
        return blockNode('text_join', {
          id: nextId('text_join'),
          mutation: mutationNode({ items: String(blocks.length) }),
          values: blocks.map((block, index) => ({ name: `ADD${index}`, block })),
        });
      }
      case 'list': {
        const blocks = node.items.map((item) => emitExpr(item, scopes));
        return blockNode('lists_create_with', {
          id: nextId('lists_create_with'),
          mutation: mutationNode({ items: String(blocks.length) }),
          values: blocks.map((block, index) => ({ name: `ADD${index}`, block })),
        });
      }
      case 'dict': {
        const pairBlocks = node.entries.map((entry) =>
          makeBlock('pair', [], [
            { name: 'KEY', block: emitExpr(entry.key, scopes) },
            { name: 'VALUE', block: emitExpr(entry.value, scopes) },
          ])
        );
        return makeBlock(
          'dictionaries_create_with',
          [],
          pairBlocks.map((block, index) => ({ name: `ADD${index}`, block })),
          { items: String(pairBlocks.length) }
        );
      }
      case 'index':
        return emitIndexExpression(node, scopes);
      case 'unary': {
        if (node.op === 'not') {
          return blockNode('logic_negate', {
            id: nextId('logic_negate'),
            values: [{ name: 'BOOL', block: emitExpr(node.expr, scopes) }],
          });
        }
        return blockNode('math_subtract', {
          id: nextId('math_subtract'),
          values: [
            { name: 'A', block: numberBlock('0') },
            { name: 'B', block: emitExpr(node.expr, scopes) },
          ],
        });
      }
      case 'binary': {
        if (node.op === '..') {
          const parts = [];
          const collect = (expr) => {
            if (expr.kind === 'binary' && expr.op === '..') {
              collect(expr.left);
              collect(expr.right);
            } else {
              parts.push(emitExpr(expr, scopes));
            }
          };
          collect(node);
          return blockNode('text_join', {
            id: nextId('text_join'),
            mutation: mutationNode({ items: String(parts.length) }),
            values: parts.map((block, index) => ({ name: `ADD${index}`, block })),
          });
        }
        if (node.op === '==' || node.op === '!=') {
          const left = emitExpr(node.left, scopes);
          const right = emitExpr(node.right, scopes);
          if (isLikelyText(node.left, scopes) || isLikelyText(node.right, scopes)) {
            return blockNode('text_compare', {
              id: nextId('text_compare'),
              fields: [{ name: 'OP', value: node.op === '==' ? 'EQUAL' : 'NEQ' }],
              values: [
                { name: 'TEXT1', block: left },
                { name: 'TEXT2', block: right },
              ],
            });
          }
          return blockNode('logic_compare', {
            id: nextId('logic_compare'),
            fields: [{ name: 'OP', value: node.op === '==' ? 'EQ' : 'NEQ' }],
            values: [
              { name: 'A', block: left },
              { name: 'B', block: right },
            ],
          });
        }
        if (['<', '<=', '>', '>='].includes(node.op)) {
          const left = emitExpr(node.left, scopes);
          const right = emitExpr(node.right, scopes);
          if (isLikelyText(node.left, scopes) || isLikelyText(node.right, scopes)) {
            if (node.op === '<' || node.op === '>') {
              return blockNode('text_compare', {
                id: nextId('text_compare'),
                fields: [{ name: 'OP', value: node.op === '<' ? 'LT' : 'GT' }],
                values: [
                  { name: 'TEXT1', block: left },
                  { name: 'TEXT2', block: right },
                ],
              });
            }
            const inner = blockNode('text_compare', {
              id: nextId('text_compare'),
              fields: [{ name: 'OP', value: node.op === '<=' ? 'GT' : 'LT' }],
              values: [
                { name: 'TEXT1', block: left },
                { name: 'TEXT2', block: right },
              ],
            });
            return blockNode('logic_negate', {
              id: nextId('logic_negate'),
              values: [{ name: 'BOOL', block: inner }],
            });
          }
          const opMap = { '<': 'LT', '<=': 'LTE', '>': 'GT', '>=': 'GTE' };
          return blockNode('math_compare', {
            id: nextId('math_compare'),
            fields: [{ name: 'OP', value: opMap[node.op] }],
            values: [
              { name: 'A', block: left },
              { name: 'B', block: right },
            ],
          });
        }
        if (node.op === 'and' || node.op === 'or') {
          return blockNode('logic_operation', {
            id: nextId('logic_operation'),
            mutation: mutationNode({ items: '2' }),
            fields: [{ name: 'OP', value: node.op === 'and' ? 'AND' : 'OR' }],
            values: [
              { name: 'A', block: emitExpr(node.left, scopes) },
              { name: 'B', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        if (node.op === '+') {
          return blockNode('math_add', {
            id: nextId('math_add'),
            mutation: mutationNode({ items: '2' }),
            values: [
              { name: 'NUM0', block: emitExpr(node.left, scopes) },
              { name: 'NUM1', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        if (node.op === '*') {
          return blockNode('math_multiply', {
            id: nextId('math_multiply'),
            mutation: mutationNode({ items: '2' }),
            values: [
              { name: 'NUM0', block: emitExpr(node.left, scopes) },
              { name: 'NUM1', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        if (node.op === '-') {
          return blockNode('math_subtract', {
            id: nextId('math_subtract'),
            values: [
              { name: 'A', block: emitExpr(node.left, scopes) },
              { name: 'B', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        if (node.op === '/') {
          return blockNode('math_division', {
            id: nextId('math_division'),
            values: [
              { name: 'A', block: emitExpr(node.left, scopes) },
              { name: 'B', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        if (node.op === '^') {
          return blockNode('math_power', {
            id: nextId('math_power'),
            values: [
              { name: 'A', block: emitExpr(node.left, scopes) },
              { name: 'B', block: emitExpr(node.right, scopes) },
            ],
          });
        }
        err(node, `Unsupported binary operator "${node.op}"`);
        break;
      }
      case 'call':
        return emitCallValue(node, scopes);
      case 'memberCall':
        return emitDictMethodCall(node, scopes, false);
      case 'member':
        err(node, `Unsupported member access ".${node.member}" (use a component property, dictionary method, or builtin call)`);
        break;
      case 'raw_expr':
        return rawNode(node.xml, node, { validateRoot: false });
      default:
        err(node, `Unsupported expression kind "${node.kind}"`);
    }
  }

  function emitStatement(stmt, scopes, loopDepth = 0) {
    switch (stmt.kind) {
      case 'assign': {
        const target = stmt.target;
        if (target.kind === 'var') {
          const found = lookupVar(target.name, scopes);
          if (!found) {
            if (uiInfo.componentInfo.has(target.name)) {
              err(
                target,
                `Cannot assign to component instance "${target.name}"; set a property with ${target.name}.Property = value`
              );
            }
            err(
              target,
              `Unknown variable "${target.name}" (declare it with top-level "var ${target.name} = ..." or use a parameter)` +
                suggestionSuffix(target.name, [
                  ...scopeVariableNames(scopes),
                  ...globalNames.keys(),
                  ...uiInfo.componentInfo.keys(),
                ])
            );
          }
          return blockNode('lexical_variable_set', {
            id: nextId('lexical_variable_set'),
            fields: [{ name: 'VAR', value: found.ref }],
            values: [{ name: 'VALUE', block: emitExpr(stmt.value, scopes) }],
          });
        }
        if (target.kind === 'prop') {
          if (target.genericType) {
            const info = makeGenericTypeInfo(target.genericType, target);
            const compBlock = makeGenericComponentValue(
              target.genericType,
              target.componentExpr,
              scopes,
              target
            );
            return makeGenericPropertySet(
              info.type,
              info.descriptor,
              target.property,
              compBlock,
              emitPropertyValue(info.descriptor, target.property, stmt.value, scopes, target),
              target
            );
          }
          const info = findComponent(target.component, target);
          findBlockProperty(info, target.property, 'set', target);
          return makeComponentSet(
            info,
            target.property,
            emitPropertyValue(info.descriptor, target.property, stmt.value, scopes, target)
          );
        }
        err(target, 'Invalid assignment target');
        break;
      }
      case 'expr_stmt': {
        const expr = stmt.expr;
        if (expr.kind !== 'call' && expr.kind !== 'memberCall') {
          err(
            expr,
            'Expression statements must be procedure/builtin calls or component method calls'
          );
        }
        return emitCallStatement(expr, scopes);
      }
      case 'if': {
        const mutationAttrs = {};
        const elseifCount = stmt.branches.length - 1;
        if (elseifCount > 0) {
          mutationAttrs.elseif = String(elseifCount);
        }
        if (stmt.elseBody) {
          mutationAttrs.else = '1';
        }
        const values = [];
        const statements = [];
        stmt.branches.forEach((branch, index) => {
          values.push({ name: `IF${index}`, block: emitExpr(branch.cond, scopes) });
          statements.push({
            name: `DO${index}`,
            blocks: emitStatementList(branch.body, scopes.concat([new Map()]), loopDepth),
          });
        });
        if (stmt.elseBody) {
          statements.push({
            name: 'ELSE',
            blocks: emitStatementList(stmt.elseBody, scopes.concat([new Map()]), loopDepth),
          });
        }
        return blockNode('controls_if', {
          id: nextId('controls_if'),
          mutation: Object.keys(mutationAttrs).length > 0 ? mutationNode(mutationAttrs) : null,
          values,
          statements,
        });
      }
      case 'forrange': {
        validateLocalName(stmt.item, stmt);
        const startBlock = emitExpr(stmt.start, scopes);
        const endBlock = emitExpr(stmt.end, scopes);
        const stepBlock = stmt.step ? emitExpr(stmt.step, scopes) : numberBlock('1');
        const inner = new Map([[stmt.item, scopeEntry(stmt.item, 'number')]]);
        const bodyBlocks = emitStatementList(
          stmt.body,
          scopes.concat([inner]),
          loopDepth + 1
        );
        return makeBlock(
          'controls_forRange',
          [{ name: 'VAR', value: stmt.item }],
          [
            { name: 'START', block: startBlock },
            { name: 'END', block: endBlock },
            { name: 'STEP', block: stepBlock },
          ],
          null,
          [{ name: 'DO', blocks: bodyBlocks }]
        );
      }
      case 'foreach': {
        validateLocalName(stmt.item, stmt);
        const listBlock = emitExpr(stmt.list, scopes);
        const inner = new Map([[stmt.item, scopeEntry(stmt.item, 'any')]]);
        const bodyBlocks = emitStatementList(
          stmt.body,
          scopes.concat([inner]),
          loopDepth + 1
        );
        return blockNode('controls_forEach', {
          id: nextId('controls_forEach'),
          fields: [{ name: 'VAR', value: stmt.item }],
          values: [{ name: 'LIST', block: listBlock }],
          statements: [{ name: 'DO', blocks: bodyBlocks }],
        });
      }
      case 'fordict': {
        validateLocalName(stmt.key, stmt);
        validateLocalName(stmt.value, stmt);
        const dictBlock = emitExpr(stmt.dict, scopes);
        const inner = new Map([
          [stmt.key, scopeEntry(stmt.key, 'any')],
          [stmt.value, scopeEntry(stmt.value, 'any')],
        ]);
        const bodyBlocks = emitStatementList(
          stmt.body,
          scopes.concat([inner]),
          loopDepth + 1
        );
        return blockNode('controls_for_each_dict', {
          id: nextId('controls_for_each_dict'),
          fields: [
            { name: 'KEY', value: stmt.key },
            { name: 'VALUE', value: stmt.value },
          ],
          values: [{ name: 'DICT', block: dictBlock }],
          statements: [{ name: 'DO', blocks: bodyBlocks }],
        });
      }
      case 'while': {
        return blockNode('controls_while', {
          id: nextId('controls_while'),
          values: [{ name: 'TEST', block: emitExpr(stmt.cond, scopes) }],
          statements: [
            {
              name: 'DO',
              blocks: emitStatementList(stmt.body, scopes.concat([new Map()]), loopDepth + 1),
            },
          ],
        });
      }
      case 'break_stmt':
        if (loopDepth === 0) {
          err(stmt, '"break" is only allowed inside a loop (forrange, foreach, or while)');
        }
        return makeBlock('controls_break');
      case 'raw_stmt':
        return rawNode(stmt.xml, stmt);
      case 'return':
        err(stmt, 'return is only supported as the final statement of a procedure');
        break;
      default:
        err(stmt, `Unsupported statement kind "${stmt.kind}"`);
    }
  }

  function emitStatementList(stmts, scopes, loopDepth = 0) {
    validateLocalDeclarations(stmts, scopes);
    const blocks = [];
    for (let i = 0; i < stmts.length; i++) {
      const stmt = stmts[i];
      if (stmt.kind === 'local') {
        const initBlock = emitExpr(stmt.expr, scopes);
        const type = inferType(stmt.expr, scopes);
        const frame = new Map([[stmt.name, scopeEntry(stmt.name, type)]]);
        const stackBlocks = emitStatementList(
          stmts.slice(i + 1),
          scopes.concat([frame]),
          loopDepth
        );
        blocks.push(makeLocalStatementBlock(stmt.name, initBlock, stackBlocks));
        break;
      }
      blocks.push(emitStatement(stmt, scopes, loopDepth));
    }
    const terminalTypes = new Set([
      'controls_openAnotherScreen',
      'controls_openAnotherScreenWithStartValue',
      'controls_closeScreen',
      'controls_closeScreenWithValue',
      'controls_closeScreenWithPlainText',
      'controls_closeApplication',
      'controls_break',
    ]);
    for (let i = 0; i < blocks.length - 1; i++) {
      const block = blocks[i];
      if (block && block.kind === 'block' && terminalTypes.has(block.type)) {
        err(
          stmts[i],
          `"${block.type}" is a terminal statement and must be the last statement in its block`
        );
      }
    }
    return blocks;
  }

  function emitReturningBody(stmts, scopes, returnExpr, proc) {
    validateLocalDeclarations(stmts, scopes);
    const firstLocal = stmts.findIndex((stmt) => stmt.kind === 'local');
    if (firstLocal === -1) {
      validateReturnType(proc, returnExpr, scopes);
      const bodyBlocks = stmts.length > 0 ? emitStatementList(stmts, scopes, 0) : [];
      if (bodyBlocks.length === 0) {
        return emitExpr(returnExpr, scopes);
      }
      return blockNode('controls_do_then_return', {
        id: nextId('controls_do_then_return'),
        values: [{ name: 'VALUE', block: emitExpr(returnExpr, scopes) }],
        statements: [{ name: 'STM', blocks: bodyBlocks }],
      });
    }
    const before = stmts.slice(0, firstLocal);
    const beforeBlocks = before.length > 0 ? emitStatementList(before, scopes, 0) : [];
    const local = stmts[firstLocal];
    const initBlock = emitExpr(local.expr, scopes);
    const type = inferType(local.expr, scopes);
    const frame = new Map([[local.name, scopeEntry(local.name, type)]]);
    const inner = emitReturningBody(
      stmts.slice(firstLocal + 1),
      scopes.concat([frame]),
      returnExpr,
      proc
    );
    const localBlock = makeLocalExpressionBlock(local.name, initBlock, inner);
    if (beforeBlocks.length === 0) {
      return localBlock;
    }
    return blockNode('controls_do_then_return', {
      id: nextId('controls_do_then_return'),
      values: [{ name: 'VALUE', block: localBlock }],
      statements: [{ name: 'STM', blocks: beforeBlocks }],
    });
  }

  function emitProcBlock(proc) {
    const meta = procMeta.get(proc.name);
    if (proc.returnType && !meta.isReturn) {
      err(
        proc,
        `Procedure "${proc.name}" is annotated to return ${proc.returnType} but has no return value`
      );
    }
    const mutation = mutationNode(
      {},
      (proc.params || []).map((param) => ({ tag: 'arg', attrs: { name: param } }))
    );
    const fields = [{ name: 'NAME', value: proc.name }];
    (proc.params || []).forEach((param, index) => {
      fields.push({ name: `VAR${index}`, value: param });
    });
    const paramTypes = procParamTypes.get(proc.name) || [];
    const scope = new Map(
      (proc.params || []).map((param, index) => [
        param,
        scopeEntry(param, paramTypes[index] || 'any'),
      ])
    );
    const statements = [];
    const values = [];
    if (meta.isReturn) {
      const returnBlock = emitReturningBody(meta.body || [], [scope], meta.returnExpr, proc);
      values.push({ name: 'RETURN', block: returnBlock });
    } else {
      const stackBlocks = emitStatementList(meta.body || [], [scope]);
      statements.push({ name: 'STACK', blocks: stackBlocks });
    }
    return blockNode(meta.isReturn ? 'procedures_defreturn' : 'procedures_defnoreturn', {
      id: nextId('proc'),
      mutation,
      fields,
      values,
      statements,
    });
  }

  function emitEventBlock(decl, node) {
    let info = null;
    let event;
    let defaultParams;
    let eventLabel;
    if (decl.generic) {
      const descriptor = genericComponentDescriptor(decl.componentType, node);
      event = findGenericEvent(descriptor, decl.componentType, decl.event, node);
      defaultParams = ['component', 'notAlreadyHandled', ...((event.params || []).map((p) => (p && p.name) || ''))];
      eventLabel = `any ${decl.componentType}.${decl.event}`;
    } else {
      info = findComponent(decl.component, node);
      event = findEvent(info, decl.event, node);
      defaultParams = (event.params || []).map((p) => (p && p.name) || '');
      eventLabel = `${decl.component}.${decl.event}`;
    }
    let names = defaultParams;
    if (decl.params !== null) {
      if (decl.params.length !== defaultParams.length) {
        err(
          node,
          `Event "${eventLabel}" expects ${defaultParams.length} parameter(s)` +
            (defaultParams.length ? ` (${defaultParams.join(', ')})` : '') +
            `, got ${decl.params.length}`
        );
      }
      const seen = new Set();
      for (let index = 0; index < decl.params.length; index++) {
        const param = decl.params[index];
        const paramNode =
          (decl.paramLocations && decl.paramLocations[index]) || node;
        validateLocalName(param, paramNode);
        if (seen.has(param)) {
          err(node, `Duplicate event parameter name "${param}"`);
        }
        seen.add(param);
      }
      names = decl.params;
    }
    const mutationAttrs = decl.generic
      ? {
          component_type: decl.componentType,
          is_generic: 'true',
          event_name: event.name,
        }
      : {
          component_type: info.type,
          is_generic: 'false',
          instance_name: info.name,
          event_name: event.name,
        };
    // Map DSL parameter aliases onto the canonical event parameter names. This
    // avoids relying on Blockly param_name mutations that external components
    // do not consistently support.
    const scope = makeEventScope(decl);
    const bodyBlocks = emitStatementList(decl.body || [], [scope]);
    return blockNode('component_event', {
      id: nextId('event'),
      mutation: mutationNode(mutationAttrs),
      fields: decl.generic ? [] : [{ name: 'COMPONENT_SELECTOR', value: info.name }],
      statements: [{ name: 'DO', blocks: bodyBlocks }],
    });
  }

  function emitGlobalBlock(decl) {
    validateGlobalInitializer(decl);
    return blockNode('global_declaration', {
      id: nextId('global'),
      fields: [{ name: 'NAME', value: decl.name }],
      values: [{ name: 'VALUE', block: emitExpr(decl.expr, []) }],
    });
  }

  procParamTypes = computeProcedureParamTypes();

  const topNodes = [];
  for (const decl of merged.declOrder) {
    if (decl.kind === 'global') {
      topNodes.push(emitGlobalBlock(decl));
    } else if (decl.kind === 'proc') {
      topNodes.push(emitProcBlock(decl));
    } else if (decl.kind === 'event') {
      topNodes.push(emitEventBlock(decl, decl));
    } else if (decl.kind === 'raw_top') {
      topNodes.push(rawNode(decl.xml, decl));
    }
  }

  let coordIndex = 0;
  for (const node of topNodes) {
    const column = coordIndex % 3;
    const row = Math.floor(coordIndex / 3);
    const x = 40 + column * 400;
    const y = 40 + row * 320;
    if (node.kind === 'raw') {
      node.xml = annotateTopRawXml(node.xml, x, y);
    } else {
      node.x = x;
      node.y = y;
    }
    coordIndex++;
  }

  return renderBkyXml(topNodes);
}


function annotateTopRawXml(xml, x, y) {
  const trimmed = String(xml || '').trim();
  const match = /^<block\b([^>]*?)(\/?)>/.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  const attrs = match[1];
  const additions = [];
  if (!/(?:^|\s)x\s*=/.test(attrs)) {
    additions.push(`x="${x}"`);
  }
  if (!/(?:^|\s)y\s*=/.test(attrs)) {
    additions.push(`y="${y}"`);
  }
  if (additions.length === 0) {
    return trimmed;
  }
  const sep = attrs && !/\s$/.test(attrs) ? ' ' : '';
  const open = `<block${attrs}${sep}${additions.join(' ')}${match[2]}>`;
  return open + trimmed.slice(match[0].length);
}

module.exports = {
  renderBkyXml,
  emitBlocks,
};
