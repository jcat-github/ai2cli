'use strict';

// Fast, offline semantic linting for local App Inventor projects.
//
// The linter intentionally avoids a full DOM dependency (jsdom/linkedom) so it
// stays a pure static analysis well under the routine-edit latency budget. It
// parses .bky XML with a small quote-aware scanner and reads .scm files through
// the existing parseScm owner.

const fs = require('fs');
const path = require('path');
const { parseScm } = require('./scm');
const { readJavaProperties } = require('./properties');
const { loadExternalComponents, findProjectRootForScm } = require('./extensions');

const ALLOWED_TOP_LEVEL = new Set([
  'component_event',
  'procedures_defnoreturn',
  'procedures_defreturn',
  'global_declaration',
]);
const LEGACY_EVENT_RE = /^[A-Za-z_][A-Za-z0-9_]*_[A-Z][A-Za-z0-9_]*$/;
const TOUCH_TARGET_TYPES = new Set(['HorizontalArrangement', 'Button']);
const LAYOUT_CONTAINER_TYPES = new Set(['Form', 'VerticalArrangement']);

function localName(raw) {
  const trimmed = String(raw || '').trim();
  const colon = trimmed.lastIndexOf(':');
  const name = colon === -1 ? trimmed : trimmed.slice(colon + 1);
  return name.toLowerCase();
}

function decodeEntities(text) {
  if (!text || text.indexOf('&') === -1) {
    return text || '';
  }
  return text.replace(/&(#x[0-9A-Fa-f]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (match, entity) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const code =
          entity[1] === 'x' || entity[1] === 'X'
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
          return match;
        }
        try {
          return String.fromCodePoint(code);
        } catch (_) {
          return match;
        }
      }
    }
  });
}

function findTagEnd(input, start) {
  let quote = null;
  for (let i = start; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    const name = match[1];
    if (name === '/' || name.startsWith('?')) {
      continue;
    }
    attrs[name] = decodeEntities(match[2] !== undefined ? match[2] : match[3]);
  }
  return attrs;
}

/**
 * Parse a .bky XML string into a lightweight element tree.
 * Throws on structurally malformed XML (unclosed tags / mismatched close).
 */
function parseBkyXml(xmlText) {
  const input = String(xmlText == null ? '' : xmlText).replace(/^\uFEFF/, '');
  const document = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [document];
  let i = 0;
  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      stack[stack.length - 1].text += decodeEntities(input.slice(i));
      break;
    }
    if (lt > i) {
      stack[stack.length - 1].text += decodeEntities(input.slice(i, lt));
    }
    if (input.startsWith('<!--', lt)) {
      const end = input.indexOf('-->', lt + 4);
      if (end === -1) {
        throw new Error('Invalid .bky XML: unclosed comment');
      }
      i = end + 3;
      continue;
    }
    if (input.startsWith('<![CDATA[', lt)) {
      const end = input.indexOf(']]>', lt + 9);
      if (end === -1) {
        throw new Error('Invalid .bky XML: unclosed CDATA section');
      }
      stack[stack.length - 1].text += input.slice(lt + 9, end);
      i = end + 3;
      continue;
    }
    if (input.startsWith('<?', lt)) {
      const end = input.indexOf('?>', lt + 2);
      if (end === -1) {
        throw new Error('Invalid .bky XML: unclosed processing instruction');
      }
      i = end + 2;
      continue;
    }
    if (input.startsWith('<!', lt)) {
      const end = findTagEnd(input, lt + 2);
      if (end === -1) {
        throw new Error('Invalid .bky XML: unclosed declaration');
      }
      i = end + 1;
      continue;
    }
    const gt = findTagEnd(input, lt + 1);
    if (gt === -1) {
      throw new Error('Invalid .bky XML: unclosed tag');
    }
    const raw = input.slice(lt + 1, gt);
    if (raw.startsWith('/')) {
      const name = localName(raw.slice(1));
      const top = stack[stack.length - 1];
      if (stack.length === 1 || top.name !== name) {
        throw new Error(
          `Invalid .bky XML: mismatched closing tag </${name}>` +
            (stack.length === 1 ? '' : ` (expected </${top.name}>)`)
        );
      }
      stack.pop();
      i = gt + 1;
      continue;
    }
    const selfClosing = /\/\s*$/.test(raw);
    const content = selfClosing ? raw.replace(/\/\s*$/, '') : raw;
    const match = /^\s*([^\s/>]+)([\s\S]*)$/.exec(content);
    if (!match) {
      throw new Error('Invalid .bky XML: malformed tag');
    }
    const node = {
      name: localName(match[1]),
      attrs: parseAttrs(match[2]),
      children: [],
      text: '',
    };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
    i = gt + 1;
  }
  if (stack.length !== 1) {
    throw new Error(`Invalid .bky XML: unclosed tag <${stack[stack.length - 1].name}>`);
  }
  const roots = document.children;
  if (roots.length !== 1 || roots[0].name !== 'xml') {
    throw new Error('Invalid .bky XML: root element must be <xml>');
  }
  return roots[0];
}

function collectBlocks(node, out) {
  if (!node || !node.children) {
    return out;
  }
  for (const child of node.children) {
    if (child.name === 'block') {
      out.push(child);
    }
    collectBlocks(child, out);
  }
  return out;
}

function findFieldDeep(block, names) {
  const wanted = names instanceof Set ? names : new Set(names);
  // Prefer direct fields on the block so a nested block's field is never
  // mistaken for the enclosing block's value.
  for (const child of block.children || []) {
    if (
      (child.name === 'field' || child.name === 'title') &&
      wanted.has(child.attrs.name)
    ) {
      return String(child.text || '').trim();
    }
  }
  function walk(node) {
    for (const child of node.children || []) {
      if (
        (child.name === 'field' || child.name === 'title') &&
        wanted.has(child.attrs.name)
      ) {
        return String(child.text || '').trim();
      }
      const found = walk(child);
      if (found) {
        return found;
      }
    }
    return '';
  }
  return walk(block);
}

function directMutation(block) {
  return (block.children || []).find((child) => child.name === 'mutation') || null;
}

function firstValueBlock(block, valueName) {
  for (const child of block.children || []) {
    if (child.name === 'value' && child.attrs.name === valueName) {
      return (child.children || []).find((node) => node.name === 'block') || null;
    }
  }
  return null;
}

function isTextGetter(block) {
  if (!block) {
    return false;
  }
  const type = block.attrs.type || '';
  if (type === 'component_set_get') {
    const mutation = directMutation(block);
    const setOrGet = mutation ? mutation.attrs.set_or_get : '';
    const property = mutation ? mutation.attrs.property_name : '';
    const propField = findFieldDeep(block, ['PROP']);
    return setOrGet === 'get' && (property === 'Text' || (!property && propField === 'Text'));
  }
  if (/_getproperty$/.test(type)) {
    return findFieldDeep(block, ['PROP']) === 'Text';
  }
  return false;
}

function isTextOperand(block) {
  return Boolean(block && (block.attrs.type === 'text' || isTextGetter(block)));
}

function blockLabel(block) {
  const type = block.attrs.type || 'unknown';
  const id = block.attrs.id;
  return id ? `${type} (id ${id})` : type;
}

function issue(rule, file, screen, message, extra) {
  return Object.assign({ rule, file, screen, message }, extra || {});
}

function hasDoStatement(block) {
  return (block.children || []).some(
    (child) => child.name === 'statement' && child.attrs.name === 'DO'
  );
}

function lintTextCoercion(allBlocks, file, screen) {
  const issues = [];
  for (const block of allBlocks) {
    if ((block.attrs.type || '') !== 'logic_compare') {
      continue;
    }
    const op = findFieldDeep(block, ['OP']);
    if (op && op !== 'EQ' && op !== 'NEQ') {
      continue;
    }
    const operands = ['A', 'B']
      .map((name) => ({ name, block: firstValueBlock(block, name) }))
      .filter((entry) => isTextOperand(entry.block));
    if (operands.length === 0) {
      continue;
    }
    const names = operands.map((entry) => entry.name).join('/');
    issues.push(
      issue(
        'text-coercion',
        file,
        screen,
        `logic_compare ${blockLabel(block)} uses a text operand (${names}) with numeric ` +
          `equality; use text_compare for exact string comparison`,
        { blockId: block.attrs.id || null, blockType: 'logic_compare' }
      )
    );
  }
  return issues;
}

function lintOrphanBlocks(topBlocks, file, screen) {
  const issues = [];
  for (const block of topBlocks) {
    const type = block.attrs.type || '';
    if (ALLOWED_TOP_LEVEL.has(type)) {
      continue;
    }
    // Older App Inventor exports name component event handlers like
    // Button1_Click instead of component_event + mutation.
    if (LEGACY_EVENT_RE.test(type) && hasDoStatement(block)) {
      continue;
    }
    issues.push(
      issue(
        'orphan-block',
        file,
        screen,
        `top-level block ${blockLabel(block)} is not an event handler, procedure, or ` +
          `global declaration; connect it or remove the dead block`,
        { blockId: block.attrs.id || null, blockType: type || null }
      )
    );
  }
  return issues;
}

function lintUnusedSymbols(allBlocks, file, screen) {
  const variableRefs = new Set();
  const procedureRefs = new Set();
  for (const block of allBlocks) {
    const type = block.attrs.type || '';
    if (type === 'lexical_variable_get' || type === 'lexical_variable_set') {
      const name = findFieldDeep(block, ['VAR']);
      if (name) {
        variableRefs.add(name);
      }
    } else if (type === 'procedures_callnoreturn' || type === 'procedures_callreturn') {
      let name = findFieldDeep(block, ['PROCNAME', 'NAME']);
      if (!name) {
        const mutation = directMutation(block);
        if (mutation && mutation.attrs.name) {
          name = mutation.attrs.name;
        }
      }
      if (name) {
        procedureRefs.add(name);
      }
    }
  }

  const issues = [];
  for (const block of allBlocks) {
    const type = block.attrs.type || '';
    if (type === 'global_declaration') {
      const name = findFieldDeep(block, ['NAME', 'VAR']);
      if (!name) {
        continue;
      }
      const referenced = variableRefs.has(name) || variableRefs.has(`global ${name}`);
      if (!referenced) {
        issues.push(
          issue(
            'unused-symbol',
            file,
            screen,
            `global "${name}" (id ${block.attrs.id || 'none'}) is declared but never referenced`,
            { blockId: block.attrs.id || null, blockType: type, symbol: name }
          )
        );
      }
    } else if (type === 'procedures_defnoreturn' || type === 'procedures_defreturn') {
      let name = findFieldDeep(block, ['NAME']);
      if (!name) {
        const mutation = directMutation(block);
        if (mutation && mutation.attrs.name) {
          name = mutation.attrs.name;
        }
      }
      if (!name) {
        continue;
      }
      if (!procedureRefs.has(name)) {
        issues.push(
          issue(
            'unused-symbol',
            file,
            screen,
            `procedure "${name}" (id ${block.attrs.id || 'none'}) is defined but never called`,
            { blockId: block.attrs.id || null, blockType: type, symbol: name }
          )
        );
      }
    }
  }
  return issues;
}

function lintStackedBlocks(topBlocks, file, screen) {
  if (topBlocks.length < 2) {
    return [];
  }
  const issues = [];
  const missing = [];
  const byCoords = new Map();
  for (const block of topBlocks) {
    const rawX = block.attrs.x;
    const rawY = block.attrs.y;
    const hasX = typeof rawX === 'string' && rawX.trim() !== '';
    const hasY = typeof rawY === 'string' && rawY.trim() !== '';
    if (!hasX || !hasY) {
      missing.push(block);
      continue;
    }
    const xNum = Number(rawX);
    const yNum = Number(rawY);
    const key =
      Number.isFinite(xNum) && Number.isFinite(yNum)
        ? `${xNum},${yNum}`
        : `${rawX.trim()},${rawY.trim()}`;
    if (!byCoords.has(key)) {
      byCoords.set(key, { x: rawX.trim(), y: rawY.trim(), blocks: [] });
    }
    byCoords.get(key).blocks.push(block);
  }
  if (missing.length > 0) {
    issues.push(
      issue(
        'stacked-blocks',
        file,
        screen,
        `${missing.length} top-level block(s) are missing x/y coordinates and will stack ` +
          `in the editor: ${missing.map(blockLabel).join(', ')}`,
        { blockIds: missing.map((block) => block.attrs.id || null).filter(Boolean) }
      )
    );
  }
  for (const entry of byCoords.values()) {
    if (entry.blocks.length >= 2) {
      issues.push(
        issue(
          'stacked-blocks',
          file,
          screen,
          `${entry.blocks.length} top-level blocks share coordinates ` +
            `(x=${entry.x}, y=${entry.y}): ${entry.blocks.map(blockLabel).join(', ')}`,
          { blockIds: entry.blocks.map((block) => block.attrs.id || null).filter(Boolean) }
        )
      );
    }
  }
  return issues;
}

function lintCrowdedLayout(parsed, file, screen) {
  const issues = [];
  const root = parsed && parsed.formObject && parsed.formObject.Properties;
  if (!root) {
    return issues;
  }
  function scanContainer(container) {
    const children = Array.isArray(container.$Components) ? container.$Components : [];
    let run = [];
    const flush = () => {
      if (run.length >= 3) {
        issues.push(
          issue(
            'crowded-layout',
            file,
            screen,
            `${container.$Type} "${container.$Name}" has ${run.length} consecutive ` +
              `Button/HorizontalArrangement children without a spacer: ` +
              `${run.map((child) => child.$Name).join(', ')}`,
            {
              component: container.$Name,
              componentType: container.$Type,
              childNames: run.map((child) => child.$Name),
            }
          )
        );
      }
      run = [];
    };
    for (const child of children) {
      if (child && TOUCH_TARGET_TYPES.has(child.$Type)) {
        run.push(child);
      } else {
        flush();
      }
    }
    flush();
    for (const child of children) {
      walkComponent(child);
    }
  }
  function walkComponent(component) {
    if (!component || typeof component !== 'object') {
      return;
    }
    if (LAYOUT_CONTAINER_TYPES.has(component.$Type)) {
      scanContainer(component);
    } else if (Array.isArray(component.$Components)) {
      for (const child of component.$Components) {
        walkComponent(child);
      }
    }
  }
  walkComponent(root);
  return issues;
}

/**
 * Lint a .bky XML string. Returns issue objects; throws on malformed XML.
 */
function lintBkyXml(xmlText, context = {}) {
  const root = parseBkyXml(xmlText);
  const topBlocks = (root.children || []).filter((child) => child.name === 'block');
  const allBlocks = collectBlocks(root, []);
  const file = context.file || '<bky>';
  const screen = context.screen || null;
  return [
    ...lintTextCoercion(allBlocks, file, screen),
    ...lintOrphanBlocks(topBlocks, file, screen),
    ...lintUnusedSymbols(allBlocks, file, screen),
    ...lintStackedBlocks(topBlocks, file, screen),
  ];
}

/**
 * Lint one screen from its .bky XML and parsed .scm form. Returns issues.
 */
function lintScreen(options = {}) {
  const relBky = options.relBky || options.bkyPath || '<bky>';
  const relScm = options.relScm || options.scmPath || '<scm>';
  const screen = options.screen || null;
  const issues = [];
  let bkyXml = options.bkyXml;
  if (bkyXml === undefined && options.bkyPath) {
    bkyXml = fs.readFileSync(options.bkyPath, 'utf8');
  }
  if (bkyXml !== undefined) {
    issues.push(...lintBkyXml(bkyXml, { file: relBky, screen }));
  }
  let parsed = options.parsed;
  if (!parsed && options.scmPath) {
    parsed = parseScm(fs.readFileSync(options.scmPath, 'utf8'));
  }
  if (parsed) {
    issues.push(...lintCrowdedLayout(parsed, relScm, screen));
  }
  return issues;
}

function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

function isEscaping(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
}

function displayPath(root, file) {
  const rel = path.relative(root, file);
  if (!rel) {
    return path.basename(file);
  }
  if (isEscaping(root, file)) {
    return file;
  }
  return toPosix(rel);
}

// True when a screen's .ai2 source (with optional Screen.<module>.ai2
// companions) exists beside a generated .scm/.bky pair.
function hasAi2ForScreen(dir, screenName) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return false;
  }
  const mainName = `${screenName}.ai2`;
  const prefix = `${screenName}.`;
  return entries.some(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith('.ai2') &&
      (entry.name === mainName ||
        (entry.name.startsWith(prefix) && entry.name.length > prefix.length + 4))
  );
}

function findPropertiesFile(startDir, maxUp = Infinity) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < maxUp; i++) {
    for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
      const candidate = path.join(dir, rel);
      try {
        if (fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch (_) {
        // Try the next candidate.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function resolveRootForProperties(propertiesPath) {
  const propertiesDir = path.dirname(propertiesPath);
  if (
    path.basename(propertiesDir) === 'youngandroidproject' &&
    path.basename(propertiesPath) === 'project.properties'
  ) {
    return path.dirname(propertiesDir);
  }
  return propertiesDir;
}

function collectScmFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return out;
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      collectScmFiles(full, out);
    } else if (entry.isFile() && /\.scm$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Lint a project directory or a single .scm screen. Pure static analysis:
 * reads project files only, never writes, builds YAIL, or touches devices.
 */
function lintTarget(targetArg, options = {}) {
  if (!targetArg) {
    throw new Error('Missing lint target: provide a project directory or .scm file');
  }
  const requested = path.resolve(targetArg);
  if (!fs.existsSync(requested)) {
    throw new Error(`Target not found: ${targetArg}`);
  }
  // Explicit targets follow symlinks to their real path; symlinks discovered
  // inside a scanned project source tree are still rejected.
  const target = fs.realpathSync(requested);
  const stat = fs.statSync(target);
  const warnings = [];
  const errors = [];
  const screens = [];
  let scope;
  let projectRoot;
  const screenEntries = [];

  if (stat.isDirectory()) {
    scope = 'project';
    const propertiesPath = findPropertiesFile(target, 1);
    if (!propertiesPath) {
      throw new Error(`project.properties not found in ${targetArg}`);
    }
    projectRoot = resolveRootForProperties(propertiesPath);
    const properties = readJavaProperties(propertiesPath);
    const propertiesDir = path.dirname(propertiesPath);
    const standardLayout =
      path.basename(propertiesDir) === 'youngandroidproject' &&
      path.basename(propertiesPath) === 'project.properties';
    const sourceRel = properties.source || (standardLayout ? '../src' : 'src');
    const sourceDir = path.resolve(propertiesDir, sourceRel);
    if (isEscaping(projectRoot, sourceDir) || path.relative(projectRoot, sourceDir) === '') {
      errors.push(
        `${displayPath(projectRoot, propertiesPath)}: "source" path escapes project root (${sourceRel})`
      );
    } else {
      let sourceStat = null;
      try {
        sourceStat = fs.lstatSync(sourceDir);
      } catch (_) {
        // Reported below.
      }
      if (!sourceStat || !sourceStat.isDirectory() || sourceStat.isSymbolicLink()) {
        errors.push(
          `${displayPath(projectRoot, propertiesPath)}: source directory not found or unsafe (${sourceRel})`
        );
      } else {
        const scmFiles = collectScmFiles(sourceDir);
        const { compileTargetInMemory } = require('./dsl');
        let ai2Files = [];
        try {
          const { listAi2Files } = require('./dsl');
          ai2Files = listAi2Files(sourceDir);
        } catch (_) {
          ai2Files = [];
        }
        if (ai2Files.length > 0) {
          try {
            const compiledProject = compileTargetInMemory(target);
            for (const compiled of compiledProject.screens) {
              const entryModule =
                compiled.modules.find(
                  (file) => path.basename(file) === `${compiled.screenName}.ai2`
                ) ||
                compiled.modules[0] ||
                compiled.scmPath;
              const rel = displayPath(projectRoot, entryModule);
              screenEntries.push({
                name: compiled.screenName,
                scmPath: compiled.scmPath,
                bkyPath: compiled.bkyPath,
                relScm: rel,
                relBky: rel,
                generated: compiled,
              });
            }
          } catch (err) {
            errors.push(err && err.message ? err.message : String(err));
          }
        }
        for (const scmPath of scmFiles) {
          const name = path.basename(scmPath, path.extname(scmPath));
          if (hasAi2ForScreen(path.dirname(scmPath), name)) {
            // Generated sibling: .ai2 is the source when present.
            continue;
          }
          const bkyPath = scmPath.replace(/\.scm$/i, '.bky');
          screenEntries.push({
            name,
            scmPath,
            bkyPath,
            relScm: displayPath(projectRoot, scmPath),
            relBky: displayPath(projectRoot, bkyPath),
          });
        }
        if (screenEntries.length === 0 && ai2Files.length === 0) {
          errors.push(
            `No .scm or .ai2 screen files found under ${displayPath(projectRoot, sourceDir)}`
          );
        }
      }
    }
  } else if (stat.isFile() && /\.ai2$/i.test(target)) {
    const { compileTargetInMemory } = require('./dsl');
    const precompiled = compileTargetInMemory(target).screens[0];
    scope = 'screen';
    const propertiesPath = findPropertiesFile(path.dirname(target));
    projectRoot = propertiesPath
      ? resolveRootForProperties(propertiesPath)
      : path.dirname(target);
    const rel = displayPath(projectRoot, target);
    screenEntries.push({
      name: precompiled.screenName,
      scmPath: precompiled.scmPath,
      bkyPath: precompiled.bkyPath,
      relScm: rel,
      relBky: rel,
      generated: precompiled,
    });
  } else if (stat.isFile() && /\.scm$/i.test(target)) {
    scope = 'screen';
    const propertiesPath = findPropertiesFile(path.dirname(target));
    projectRoot = propertiesPath
      ? resolveRootForProperties(propertiesPath)
      : path.dirname(target);
    const bkyPath = target.replace(/\.scm$/i, '.bky');
    screenEntries.push({
      name: path.basename(target, path.extname(target)),
      scmPath: target,
      bkyPath,
      relScm: displayPath(projectRoot, target),
      relBky: displayPath(projectRoot, bkyPath),
    });
  } else {
    throw new Error(`Expected a project directory, .scm, or .ai2 file: ${targetArg}`);
  }

  const resolvedRoot =
    projectRoot ||
    (scope === 'screen' ? findProjectRootForScm(screenEntries[0].scmPath) : target);
  const extensionsInfo = loadExternalComponents(resolvedRoot);
  errors.push(...extensionsInfo.errors);

  for (const entry of screenEntries) {
    const name = entry.name;
    const relScm = entry.relScm;
    let bkyPath = entry.bkyPath;
    let relBky = entry.relBky;
    const generated = entry.generated || null;
    if (!generated && scope === 'screen') {
      // Explicit .scm target: follow a symlinked sibling .bky to its real path.
      try {
        const realBky = fs.realpathSync(bkyPath);
        if (realBky !== bkyPath) {
          bkyPath = realBky;
          relBky = displayPath(projectRoot, bkyPath);
        }
      } catch (_) {
        // Missing targets are reported below.
      }
    }
    screens.push({ name, scmPath: entry.scmPath, bkyPath, relScm, relBky });
    let parsed = null;
    try {
      parsed = parseScm(
        generated ? generated.scm : fs.readFileSync(entry.scmPath, 'utf8')
      );
    } catch (err) {
      errors.push(`${relScm}: ${err.message}`);
    }
    let bkyXml;
    if (generated) {
      bkyXml = generated.bky;
    } else {
      try {
        if (scope === 'screen') {
          const bkyStat = fs.statSync(bkyPath);
          if (!bkyStat.isFile()) {
            errors.push(`${relBky}: blocks path is not a regular file`);
          } else {
            bkyXml = fs.readFileSync(bkyPath, 'utf8');
          }
        } else {
          const bkyStat = fs.lstatSync(bkyPath);
          if (bkyStat.isSymbolicLink()) {
            errors.push(`${relBky}: symlinks are not allowed`);
          } else if (!bkyStat.isFile()) {
            errors.push(`${relBky}: blocks path is not a regular file`);
          } else {
            bkyXml = fs.readFileSync(bkyPath, 'utf8');
          }
        }
      } catch (err) {
        if (err.code === 'ENOENT') {
          errors.push(`${relBky}: matching blocks file not found`);
        } else {
          errors.push(`${relBky}: ${err.message}`);
        }
      }
    }
    if (bkyXml === undefined) {
      continue;
    }
    try {
      warnings.push(
        ...lintScreen({
          bkyXml,
          parsed,
          relBky,
          relScm,
          screen: name,
        })
      );
    } catch (err) {
      errors.push(`${relBky}: ${err.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    target,
    scope,
    projectRoot,
    externalComponents: extensionsInfo.components,
    screens,
    warnings,
    errors,
    warningCount: warnings.length,
  };
}

function formatIssue(issueEntry) {
  const file = issueEntry.file || '';
  const rule = issueEntry.rule || 'lint';
  const message = issueEntry.message || '';
  return file ? `${file}: [${rule}] ${message}` : `[${rule}] ${message}`;
}

module.exports = {
  lintTarget,
  lintScreen,
  lintBkyXml,
  lintCrowdedLayout,
  parseBkyXml,
  formatIssue,
};
