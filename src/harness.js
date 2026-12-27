'use strict';

const fs = require('fs');
const vm = require('vm');
const { assertVendor, getScriptOrder } = require('./upstream');

// Block types that are serialized with a <mutation> child. Blocks in this set
// that omit the mutation load with silently wrong defaults (or fail late in
// Blockly), so the fast preflight below rejects them before any DOM/Blockly
// bootstrap happens.
const MUTATION_REQUIRED_BLOCKS = new Set([
  'mutator_container',
  'component_all_component_block',
  'component_event',
  'component_method',
  'component_set_get',
  'component_component_block',
  'dictionaries_create_with',
  'helpers_dropdown',
  'helpers_screen_names',
  'helpers_assets',
  'helpers_providermodel',
  'helpers_provider',
  'local_declaration_statement',
  'local_declaration_expression',
  'lists_create_with',
  'lists_add_items',
  'logic_operation',
  'logic_or',
  'math_add',
  'math_multiply',
  'math_bitwise',
  'math_on_list',
  'matrices_create',
  'matrices_get_cell',
  'matrices_set_cell',
  'matrices_add',
  'matrices_multiply',
  'matrices_is_matrix',
  'obfuscated_text',
  'procedures_defnoreturn',
  'procedures_defreturn',
  'procedures_defanonnoreturn',
  'procedures_defanonreturn',
  'procedures_callnoreturn',
  'procedures_callreturn',
  'procedures_callanonnoreturn',
  'procedures_callanonreturn',
  'text_contains',
  'text_join',
  'text_split',
]);

const MODE_MUTATION_BLOCKS = new Set(['text_contains', 'text_split']);
const ITEMS_MUTATION_BLOCKS = new Set([
  'math_add',
  'math_multiply',
  'text_join',
  'logic_operation',
]);

function lineColAt(text, index) {
  let line = 1;
  let col = 1;
  const end = Math.min(index, text.length);
  for (let i = 0; i < end; i++) {
    if (text[i] === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
  }
  return `${line}:${col}`;
}

function invalidBky(text, message, index) {
  return new Error(`Invalid .bky XML: ${message} at ${lineColAt(text, index)}`);
}

function findTagEnd(text, start) {
  let quote = null;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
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

function findDeclarationEnd(text, start) {
  let quote = null;
  let bracketDepth = 0;
  for (let i = start + 2; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '[') {
      bracketDepth++;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === '>' && bracketDepth === 0) {
      return i;
    }
  }
  return -1;
}

function parseXmlAttributes(raw, text, tagIndex) {
  const attrs = Object.create(null);
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /\s/.test(raw[i])) {
      i++;
    }
    if (i >= raw.length) {
      break;
    }
    const nameStart = i;
    while (i < raw.length && !/[\s=]/.test(raw[i])) {
      i++;
    }
    const name = raw.slice(nameStart, i);
    if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(name)) {
      throw invalidBky(text, `invalid attribute name "${name}"`, tagIndex);
    }
    while (i < raw.length && /\s/.test(raw[i])) {
      i++;
    }
    if (raw[i] !== '=') {
      throw invalidBky(text, `attribute "${name}" has no value`, tagIndex);
    }
    i++;
    while (i < raw.length && /\s/.test(raw[i])) {
      i++;
    }
    const quote = raw[i];
    if (quote !== '"' && quote !== "'") {
      throw invalidBky(text, `attribute "${name}" must be quoted`, tagIndex);
    }
    i++;
    const valueStart = i;
    while (i < raw.length && raw[i] !== quote) {
      i++;
    }
    if (i >= raw.length) {
      throw invalidBky(text, `unterminated attribute "${name}"`, tagIndex);
    }
    attrs[name] = raw.slice(valueStart, i);
    i++;
  }
  return attrs;
}

function blockLabel(frame) {
  const type = frame.attrs.type || '?';
  const id = frame.attrs.id ? ` id="${frame.attrs.id}"` : '';
  return `<block type="${type}"${id}>`;
}

function checkBlockMutation(frame, text, tagIndex) {
  const type = frame.attrs.type;
  if (!type) {
    throw invalidBky(text, 'block is missing its type attribute', tagIndex);
  }
  const label = blockLabel(frame);

  if (MUTATION_REQUIRED_BLOCKS.has(type) || /_(set|get)property$/.test(type)) {
    if (!frame.hasMutation) {
      throw invalidBky(text, `${label} is missing required <mutation> child`, tagIndex);
    }
    if (MODE_MUTATION_BLOCKS.has(type) && !frame.mutationAttrs.mode) {
      throw invalidBky(
        text,
        `${label} <mutation> is missing required "mode" attribute`,
        tagIndex
      );
    }
    if (ITEMS_MUTATION_BLOCKS.has(type) && !frame.mutationAttrs.items) {
      throw invalidBky(
        text,
        `${label} <mutation> is missing required "items" attribute`,
        tagIndex
      );
    }
  }

  if (type === 'controls_if') {
    let needsMutation = false;
    let needsElse = false;
    let needsElseif = false;
    for (const child of frame.childTags) {
      if (child.tag === 'statement') {
        const name = child.attrs.name || '';
        if (name === 'ELSE') {
          needsMutation = true;
          needsElse = true;
        } else if (/^DO[1-9]\d*$/.test(name)) {
          needsMutation = true;
          needsElseif = true;
        }
      } else if (child.tag === 'value' && /^IF[1-9]\d*$/.test(child.attrs.name || '')) {
        needsMutation = true;
        needsElseif = true;
      }
    }
    if (needsMutation) {
      if (!frame.hasMutation) {
        throw invalidBky(
          text,
          `${label} has else/elseif branches but is missing required <mutation> child`,
          tagIndex
        );
      }
      if (needsElse && !frame.mutationAttrs.else) {
        throw invalidBky(text, `${label} has an ELSE branch but mutation lacks "else"`, tagIndex);
      }
      if (needsElseif && !frame.mutationAttrs.elseif) {
        throw invalidBky(
          text,
          `${label} has elseif branches but mutation lacks "elseif"`,
          tagIndex
        );
      }
    }
  }
}

/**
 * Fast, allocation-light XML well-formedness and mutation preflight for .bky
 * files. Runs over the raw XML text (no DOM/Blockly bootstrap) so malformed
 * files fail in milliseconds instead of stalling the full generator.
 */
function preflightBkyXml(bkyXml) {
  const text = bkyXml && String(bkyXml).trim() ? String(bkyXml) : '';
  if (!text) {
    throw invalidBky('', 'missing root element', 0);
  }
  const stack = [];
  let rootSeen = false;
  let rootName = null;
  let i = 0;

  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt === -1) {
      const trailing = text.slice(i);
      if (stack.length === 0 && trailing.trim() !== '') {
        throw invalidBky(text, 'unexpected text outside the root element', i);
      }
      break;
    }
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end === -1) {
        throw invalidBky(text, 'unterminated comment', lt);
      }
      i = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      if (end === -1) {
        throw invalidBky(text, 'unterminated CDATA section', lt);
      }
      i = end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      if (end === -1) {
        throw invalidBky(text, 'unterminated processing instruction', lt);
      }
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const end = findDeclarationEnd(text, lt);
      if (end === -1) {
        throw invalidBky(text, 'unterminated declaration', lt);
      }
      i = end + 1;
      continue;
    }
    if (text.startsWith('</', lt)) {
      const end = text.indexOf('>', lt + 2);
      if (end === -1) {
        throw invalidBky(text, 'unterminated closing tag', lt);
      }
      const name = text.slice(lt + 2, end).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(name)) {
        throw invalidBky(text, `invalid closing tag </${name}>`, lt);
      }
      const frame = stack.pop();
      if (!frame) {
        throw invalidBky(text, `unexpected closing tag </${name}>`, lt);
      }
      if (frame.name !== name) {
        throw invalidBky(text, `mismatched closing tag </${name}> for <${frame.name}>`, lt);
      }
      if (frame.name === 'block') {
        checkBlockMutation(frame, text, frame.tagIndex);
      }
      i = end + 1;
      continue;
    }

    const end = findTagEnd(text, lt);
    if (end === -1) {
      throw invalidBky(text, 'unterminated tag', lt);
    }
    let body = text.slice(lt + 1, end).trim();
    if (!body) {
      throw invalidBky(text, 'empty tag', lt);
    }
    let selfClosing = false;
    if (body.endsWith('/')) {
      selfClosing = true;
      body = body.slice(0, -1).trim();
    }
    const nameMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)/.exec(body);
    if (!nameMatch) {
      throw invalidBky(text, 'invalid tag name', lt);
    }
    const name = nameMatch[1];
    const attrs = parseXmlAttributes(body.slice(nameMatch[0].length), text, lt);

    if (stack.length === 0) {
      if (rootSeen) {
        throw invalidBky(text, 'multiple root elements', lt);
      }
      rootSeen = true;
      rootName = name;
    }
    const parent = stack[stack.length - 1];
    if (name === 'mutation') {
      if (!parent || parent.name !== 'block') {
        throw invalidBky(text, '<mutation> must be a direct child of <block>', lt);
      }
      parent.hasMutation = true;
      parent.mutationAttrs = attrs;
    } else if (parent && parent.name === 'block') {
      parent.childTags.push({ tag: name, attrs });
    }

    if (name === 'block') {
      const frame = {
        name: 'block',
        attrs,
        hasMutation: false,
        mutationAttrs: Object.create(null),
        childTags: [],
        tagIndex: lt,
      };
      if (selfClosing) {
        checkBlockMutation(frame, text, lt);
      } else {
        stack.push(frame);
      }
    } else if (!selfClosing) {
      stack.push({ name, attrs });
    }
    i = end + 1;
  }

  if (stack.length > 0) {
    const frame = stack[stack.length - 1];
    throw invalidBky(text, `unclosed <${frame.name}>`, text.length);
  }
  if (!rootSeen) {
    throw invalidBky(text, 'missing root element', 0);
  }
  if (rootName !== 'xml') {
    throw invalidBky(text, 'root element must be <xml>', 0);
  }
  return text;
}

// Minimal browser APIs Blockly's SVG renderer and measurement code expect that
// linkedom/jsdom do not implement. They are pure layout/measurement shims; no
// network or file access is involved.
function installDomShims(window) {
  const SVGProto = window.SVGElement && window.SVGElement.prototype;
  if (SVGProto) {
    SVGProto.getBBox = function getBBox() {
      return { x: 0, y: 0, width: 100, height: 20 };
    };
    SVGProto.getComputedTextLength = function getComputedTextLength() {
      return 50;
    };
    SVGProto.getTotalLength = function getTotalLength() {
      return 10;
    };
    SVGProto.getScreenCTM = function getScreenCTM() {
      return {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        e: 0,
        f: 0,
        inverse() {
          return this;
        },
        multiply() {
          return this;
        },
      };
    };
    if (!window.SVGSVGElement) {
      try {
        window.SVGSVGElement = window.SVGElement;
      } catch (_) {
        // Keep the fallback unavailable if the property is read-only.
      }
    }
    if (window.SVGSVGElement && window.SVGSVGElement.prototype) {
      window.SVGSVGElement.prototype.createSVGPoint = function createSVGPoint() {
        return {
          x: 0,
          y: 0,
          matrixTransform() {
            return { x: this.x, y: this.y };
          },
        };
      };
    }
  }

  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    });
  }
  // Blockly's sound manager and other paths use fetch; keep the runtime local-only.
  window.fetch = async () => ({ arrayBuffer: async () => new ArrayBuffer(0) });

  const CanvasProto = window.HTMLCanvasElement && window.HTMLCanvasElement.prototype;
  if (CanvasProto) {
    CanvasProto.getContext = () => ({
      measureText(text) {
        return { width: String(text).length * 8 };
      },
    });
  }

  if (typeof window.getComputedStyle !== 'function') {
    window.getComputedStyle = () =>
      new Proxy(
        {
          getPropertyValue() {
            return '';
          },
          fontSize: '12px',
          fontWeight: 'normal',
          fontFamily: 'sans-serif',
          letterSpacing: 'normal',
          wordSpacing: 'normal',
        },
        {
          get(target, property) {
            return property in target ? target[property] : '';
          },
        }
      );
  }
  if (typeof window.addEventListener !== 'function') {
    window.addEventListener = () => {};
    window.removeEventListener = () => {};
    window.dispatchEvent = () => true;
    window.postMessage = () => {};
  }
  if (typeof window.XMLSerializer !== 'function') {
    window.XMLSerializer = class XMLSerializer {
      serializeToString(node) {
        if (node === null || node === undefined) {
          return '';
        }
        return typeof node === 'string' ? node : String(node);
      }
    };
  }
  if (typeof window.requestAnimationFrame !== 'function') {
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
  }
  const ElementProto = window.Element && window.Element.prototype;
  if (ElementProto && typeof ElementProto.getBoundingClientRect !== 'function') {
    ElementProto.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
    });
  }
}

function quietConsole() {
  return {
    log() {},
    info() {},
    warn() {},
    error() {},
    debug() {},
  };
}

// App Inventor block/field classes assume a rendered SVG workspace. In the
// headless generation path we only need block/field models, so neutralize the
// visual initialization hooks before any project data is loaded.
function installHeadlessBlockShims(window) {
  const B = window.Blockly;
  const noop = function () {};
  B.Block.prototype.queueRender = noop;
  B.Block.prototype.render = noop;
  B.Block.prototype.renderEfficiently = noop;
  if (typeof B.Block.prototype.initSvg !== 'function') {
    B.Block.prototype.initSvg = noop;
  }
  if (typeof B.Block.prototype.setWarningHandler !== 'function') {
    B.Block.prototype.setWarningHandler = noop;
  }
  if (typeof B.Block.prototype.getSvgRoot !== 'function') {
    B.Block.prototype.getSvgRoot = function getSvgRoot() {
      return null;
    };
  }
  // Fields still keep their model (value/options/validators), but App
  // Inventor's explicit field.init() calls only need a placeholder DOM root.
  B.Field.prototype.init = function init() {
    this.fieldGroup_ = this.fieldGroup_ || {};
  };
  // math_number_radix calls the multiselect plugin's undo-suppression helper
  // while its dropdown validates during block construction. The headless
  // runtime does not boot the editor's multiselect plugin, so provide the
  // same record-undo guard directly; validation of the block itself must not
  // depend on whether a full editor workspace exists.
  if (window.AI && window.AI.Blockly) {
    if (!window.AI.Blockly.multiselect) {
      window.AI.Blockly.multiselect = {};
    }
    if (typeof window.AI.Blockly.multiselect.withoutMultiFieldUpdates !== 'function') {
      window.AI.Blockly.multiselect.withoutMultiFieldUpdates = function withoutMultiFieldUpdates(fn) {
        const events = B.Events;
        const canToggleUndo =
          events &&
          typeof events.getRecordUndo === 'function' &&
          typeof events.setRecordUndo === 'function';
        const previous = canToggleUndo ? events.getRecordUndo() : undefined;
        if (canToggleUndo) {
          events.setRecordUndo(false);
        }
        try {
          return fn();
        } finally {
          if (canToggleUndo) {
            events.setRecordUndo(previous);
          }
        }
      };
    }
  }
}

function loadScripts(window, evalScript) {
  for (const file of getScriptOrder()) {
    try {
      evalScript(fs.readFileSync(file, 'utf8'), file);
    } catch (err) {
      throw new Error(`Failed to load vendored script ${file}: ${err.message}`);
    }
  }
  // Same compatibility mapping upstream's blocklyeditor/tests/testCommon.js applies
  // after the field-colour plugin has been loaded.
  if (typeof window.FieldColour === 'function') {
    window.Blockly.FieldColour = window.FieldColour;
  } else if (typeof window.registerFieldColour === 'function') {
    window.registerFieldColour();
  }
  installDomShims(window);
}

/**
 * Shared Blockly workspace orchestration used by both DOM backends.
 * One runtime can be reused for many screens/reloads: the expensive vendored
 * Blockly/component bootstrap happens once, and each run clears the workspace
 * instead of rebuilding the DOM realm.
 */
function createBlocklyRuntime(window, { name, closeDom }) {
  installHeadlessBlockShims(window);
  let workspace = null;
  let workspaceFormName = null;
  const builtinComponentTypes = Array.isArray(window.componentTypeJson)
    ? window.componentTypeJson.slice()
    : [];
  const builtinTypeNames = new Set(
    builtinComponentTypes
      .filter((component) => component && typeof component.name === 'string')
      .map((component) => component.name)
  );
  let externalComponentTypes = [];

  function normalizeExternalTypes(descriptors) {
    if (!Array.isArray(descriptors)) {
      return [];
    }
    return descriptors
      .filter((descriptor) => descriptor && typeof descriptor === 'object')
      .map((descriptor) => ({
        properties: [],
        blockProperties: [],
        events: [],
        methods: [],
        ...descriptor,
        version:
          descriptor.version === undefined || descriptor.version === null
            ? descriptor.version
            : String(descriptor.version),
        external: 'true',
      }))
      .filter(
        (descriptor) =>
          typeof descriptor.name === 'string' &&
          descriptor.name.length > 0 &&
          typeof descriptor.type === 'string' &&
          descriptor.type.length > 0
      );
  }

  function registerExternalComponents(descriptors) {
    const nextTypes = normalizeExternalTypes(descriptors);
    const nextNames = new Set(nextTypes.map((descriptor) => descriptor.name));
    if (workspace && workspace.componentDb_ && workspace.componentDb_.types_) {
      for (const previous of externalComponentTypes) {
        if (
          previous &&
          !nextNames.has(previous.name) &&
          !builtinTypeNames.has(previous.name)
        ) {
          delete workspace.componentDb_.types_[previous.name];
        }
      }
    }
    externalComponentTypes = nextTypes;
    window.componentTypeJson = [...builtinComponentTypes, ...externalComponentTypes];
    if (workspace && nextTypes.length > 0) {
      workspace.componentDb_.populateTypes(
        JSON.parse(JSON.stringify(nextTypes))
      );
    }
    return nextTypes.length;
  }

  function disposeWorkspace() {
    if (workspace) {
      try {
        const B = window.Blockly;
        const eventsWereEnabled =
          B.Events && typeof B.Events.isEnabled === 'function' ? B.Events.isEnabled() : true;
        if (B.Events) {
          B.Events.disable();
        }
        try {
          if (typeof workspace.dispose === 'function') {
            workspace.dispose();
          }
        } finally {
          if (B.Events && eventsWereEnabled) {
            B.Events.enable();
          }
        }
      } catch (_) {
        // Best-effort disposal of a partially initialized workspace.
      }
      if (window.Blockly.allWorkspaces && workspaceFormName) {
        delete window.Blockly.allWorkspaces[workspaceFormName];
      }
    }
    workspace = null;
    workspaceFormName = null;
  }

  function ensureWorkspace(formName) {
    if (workspace && workspaceFormName === formName) {
      return workspace;
    }
    if (workspace) {
      disposeWorkspace();
    }
    const B = window.Blockly;
    // A model-only Blockly.Workspace avoids creating SVG attributes, field
    // widgets, toolbox/flyout/backpack plugins, and focus managers for every
    // block while retaining all App Inventor block/mutation/generator logic.
    workspace = new B.Workspace();
    workspaceFormName = formName;
    workspace.formName = formName;
    workspace.screenList_ = [];
    workspace.assetList_ = [];
    workspace.componentDb_ = new B.ComponentDatabase();
    workspace.procedureDb_ = new B.ProcedureDatabase(workspace);
    workspace.variableDb_ = new B.VariableDatabase();
    workspace.typeBlock_ = { needsReload: { components: false } };
    workspace.populateComponentTypes = function populateComponentTypes(str, translations) {
      this.componentDb_.populateTypes(JSON.parse(str));
      if (translations) {
        this.componentDb_.populateTranslations(translations);
      }
    };
    workspace.addComponent = function addComponent(uid, instanceName, typeName) {
      if (this.componentDb_.addInstance(uid, instanceName, typeName)) {
        if (this.typeBlock_ && this.typeBlock_.needsReload) {
          this.typeBlock_.needsReload.components = true;
        }
      }
      return this;
    };
    if (B.WorkspaceSvg && B.WorkspaceSvg.prototype.buildComponentMap) {
      workspace.buildComponentMap = B.WorkspaceSvg.prototype.buildComponentMap;
    }
    if (typeof workspace.getVariableDatabase !== 'function') {
      workspace.getVariableDatabase = function getVariableDatabase() {
        return this.variableDb_;
      };
    }
    workspace.addWarningHandler = function addWarningHandler() {};
    workspace.populateComponentTypes(
      JSON.stringify([...builtinComponentTypes, ...externalComponentTypes]),
      {}
    );
    if (B.allWorkspaces) {
      B.allWorkspaces[formName] = workspace;
    }
    if (B.common && typeof B.common.setMainWorkspace === 'function') {
      B.common.setMainWorkspace(workspace);
    }
    return workspace;
  }

  /**
   * Clear blocks, component bindings, and procedure registrations so the
   * initialized runtime can serve the next reload cleanly.
   */
  function reset() {
    if (!workspace) {
      return;
    }
    const B = window.Blockly;
    const eventsWereEnabled =
      B.Events && typeof B.Events.isEnabled === 'function' ? B.Events.isEnabled() : true;
    if (B.Events) {
      B.Events.disable();
    }
    try {
      workspace.clear();
      const procedureDb =
        typeof workspace.getProcedureDatabase === 'function'
          ? workspace.getProcedureDatabase()
          : null;
      if (procedureDb && typeof procedureDb.clear === 'function') {
        procedureDb.clear();
      }
      const componentDb =
        typeof workspace.getComponentDatabase === 'function'
          ? workspace.getComponentDatabase()
          : null;
      if (componentDb) {
        if (componentDb.instances_) {
          for (const key of Object.keys(componentDb.instances_)) {
            delete componentDb.instances_[key];
          }
        }
        if (componentDb.instanceNameUid_) {
          for (const key of Object.keys(componentDb.instanceNameUid_)) {
            delete componentDb.instanceNameUid_[key];
          }
        }
      }
      if (workspace.typeBlock_ && workspace.typeBlock_.needsReload) {
        workspace.typeBlock_.needsReload = { components: true };
      }
    } finally {
      if (B.Events && eventsWereEnabled) {
        B.Events.enable();
      }
    }
  }

  function hydrateComponents(formObject) {
    reset();
    const ws = ensureWorkspace(formObject.Properties.$Name);
    function define(component) {
      ws.addComponent(component.Uuid, component.$Name, component.$Type);
      if (Array.isArray(component.$Components)) {
        for (const child of component.$Components) {
          define(child);
        }
      }
    }
    define(formObject.Properties);
    return ws;
  }

  function parseAndValidateBkyXml(bkyXml, { preflighted = false } = {}) {
    const text = preflighted ? bkyXml : preflightBkyXml(bkyXml);
    const xmlDoc = new window.DOMParser().parseFromString(text, 'text/xml');
    const parserErrors = xmlDoc.getElementsByTagName
      ? xmlDoc.getElementsByTagName('parsererror')
      : [];
    if (parserErrors.length > 0) {
      throw new Error(
        'Invalid .bky XML: ' +
          (parserErrors[0].textContent || 'XML parser error').trim().slice(0, 300)
      );
    }
    return text;
  }

  function loadBlocks(formJsonText, bkyXml, options = {}) {
    const ws = ensureWorkspace(JSON.parse(formJsonText).Properties.$Name);
    const text = parseAndValidateBkyXml(bkyXml, options);

    // Upstream Blockly.SaveFile.load behavior, but against our explicit workspace:
    // upgrade component/language versions, then call Blockly.Xml.domToWorkspace internally.
    try {
      window.Blockly.Events.disable();
      window.Blockly.Block.isRenderingOn = false;
      window.Blockly.Versioning.upgrade(formJsonText, text, ws);
    } finally {
      window.Blockly.Block.isRenderingOn = true;
      window.Blockly.Events.enable();
    }

    const allBlocks = ws.getAllBlocks(false);
    const componentDb = ws.getComponentDatabase();
    for (const block of allBlocks) {
      if (block.category === 'Component' && typeof block.verify === 'function') {
        block.verify();
      }
    }
    const badBlocks = [];
    for (const block of allBlocks) {
      if (block.isBad) {
        badBlocks.push({
          reason: 'invalid component block or mutation',
          type: block.type,
          instanceName: block.instanceName,
          typeName: block.typeName,
          eventName: block.eventName,
          methodName: block.methodName,
        });
        continue;
      }
      if (block.category !== 'Component') {
        continue;
      }
      if (!block.isGeneric && block.instanceName) {
        const instance = componentDb.getInstance(block.instanceName);
        if (!instance) {
          badBlocks.push({
            reason: 'unknown component instance',
            type: block.type,
            instanceName: block.instanceName,
          });
        } else if (instance.typeName !== block.typeName) {
          badBlocks.push({
            reason: 'component type mismatch',
            type: block.type,
            instanceName: block.instanceName,
            expected: instance.typeName,
            actual: block.typeName,
          });
        }
      } else if (block.isGeneric && block.typeName && !componentDb.hasType(block.typeName)) {
        badBlocks.push({
          reason: 'unknown component type',
          type: block.type,
          typeName: block.typeName,
        });
      }
    }
    if (badBlocks.length > 0) {
      throw new Error(
        'Unresolved component or mutation bindings in .bky: ' + JSON.stringify(badBlocks)
      );
    }

    return {
      blockCount: allBlocks.length,
      topLevelBlockCount: ws.getTopBlocks(false).length,
      hasEvents: allBlocks.some((block) => block.type === 'component_event'),
    };
  }

  function generateYail(formJsonText, packageName, forRepl) {
    const ws = ensureWorkspace(JSON.parse(formJsonText).Properties.$Name);
    const code = window.AI.Yail.getFormYail(formJsonText, packageName, Boolean(forRepl), ws);
    if (typeof code !== 'string') {
      throw new Error('AI.Yail.getFormYail did not return a string');
    }
    return code;
  }

  function close() {
    try {
      disposeWorkspace();
    } finally {
      if (typeof closeDom === 'function') {
        closeDom();
      }
    }
  }

  return {
    name,
    window,
    createWorkspace: ensureWorkspace,
    registerExternalComponents,
    hydrateComponents,
    loadBlocks,
    generateYail,
    reset,
    close,
  };
}

/**
 * Create a linkedom-backed headless App Inventor runtime (default, fast).
 *
 * linkedom supplies parseHTML/DOMParser and the DOM classes; the vendored
 * Blockly scripts run in an isolated vm realm so Node's CommonJS globals do
 * not leak into the browser-style UMD wrappers.
 */
function createLinkedomRuntime({ verbose = false } = {}) {
  assertVendor();
  let linkedom;
  try {
    linkedom = require('linkedom');
  } catch (err) {
    throw new Error(`linkedom is not installed (${err.message})`);
  }
  const { parseHTML } = linkedom;
  const { window: linkedomWindow, document } = parseHTML(
    '<!doctype html><html><head></head><body><div id="blocklyDiv"></div></body></html>'
  );

  // Blockly passes document.addEventListener around unbound; linkedom's
  // EventTarget implementation needs the receiver to find its listener map.
  document.addEventListener = document.addEventListener.bind(document);
  document.removeEventListener = document.removeEventListener.bind(document);

  const sandbox = {};
  for (const [key, value] of Object.entries(linkedom)) {
    if (
      key === 'parseHTML' ||
      key === 'parseJSON' ||
      key === 'toJSON' ||
      key === 'illegalConstructor' ||
      key === 'Facades' ||
      key === 'HTMLClasses'
    ) {
      continue;
    }
    if (typeof value === 'function' || (value && typeof value === 'object')) {
      sandbox[key] = value;
    }
  }
  for (const key of [
    'Image',
    'MutationObserver',
    'URL',
    'URLSearchParams',
    'Blob',
    'File',
    'FormData',
    'DOMException',
    'Event',
    'EventTarget',
    'CustomEvent',
    'InputEvent',
    'NodeFilter',
    'NodeList',
    'Range',
  ]) {
    if (sandbox[key] === undefined && linkedomWindow[key] !== undefined) {
      sandbox[key] = linkedomWindow[key];
    }
  }
  for (const key of [
    'FocusEvent',
    'KeyboardEvent',
    'MouseEvent',
    'PointerEvent',
    'TouchEvent',
    'DragEvent',
    'WheelEvent',
    'ErrorEvent',
    'ProgressEvent',
  ]) {
    if (typeof sandbox[key] !== 'function') {
      sandbox[key] = sandbox.Event;
    }
  }

  const unrefTimer = (handle) => {
    if (handle && typeof handle.unref === 'function') {
      handle.unref();
    }
    return handle;
  };

  sandbox.document = document;
  sandbox.navigator = linkedomWindow.navigator;
  sandbox.location = new URL('http://localhost/');
  sandbox.performance = performance;
  sandbox.console = verbose ? console : quietConsole();
  sandbox.setTimeout = (fn, delay, ...args) => unrefTimer(setTimeout(fn, delay, ...args));
  sandbox.clearTimeout = clearTimeout;
  sandbox.setInterval = (fn, delay, ...args) => unrefTimer(setInterval(fn, delay, ...args));
  sandbox.clearInterval = clearInterval;
  sandbox.queueMicrotask = queueMicrotask;
  sandbox.atob = atob;
  sandbox.btoa = btoa;
  sandbox.structuredClone = structuredClone;
  sandbox.requestAnimationFrame = (cb) => unrefTimer(setTimeout(() => cb(Date.now()), 0));
  sandbox.cancelAnimationFrame = clearTimeout;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.top = sandbox;
  sandbox.parent = sandbox;
  sandbox.frames = sandbox;
  sandbox.globalThis = sandbox;
  try {
    Object.defineProperty(document, 'defaultView', { value: sandbox, configurable: true });
  } catch (_) {
    // linkedom exposes defaultView through its window wrapper; this is only a
    // convenience alignment for scripts that consult document.defaultView.
  }

  // Blockly's UMD bundle touches browser globals (e.g. top.addEventListener,
  // getComputedStyle, fetch) during script evaluation, so install the shims
  // before running the vendored scripts as well as after.
  installDomShims(sandbox);
  const context = vm.createContext(sandbox);
  loadScripts(sandbox, (code, filename) => {
    vm.runInContext(code, context, { filename });
  });

  // linkedom reports SVG tag names in upper case (like HTML). Blockly walks
  // the SVG parent chain looking for tagName === "svg", so normalize SVG tags
  // to the spec/browser lowercase form.
  const SVGProto = linkedomWindow.SVGElement && linkedomWindow.SVGElement.prototype;
  if (SVGProto) {
    try {
      Object.defineProperty(SVGProto, 'tagName', {
        configurable: true,
        get() {
          return String(this.localName || '').toLowerCase();
        },
      });
    } catch (_) {
      // Fall through; the runtime will report the failure on workspace creation.
    }
  }

  return createBlocklyRuntime(sandbox, {
    name: 'linkedom',
    closeDom: () => {},
  });
}

/**
 * Create a jsdom-backed headless App Inventor runtime (fallback).
 *
 * Stage 2 loads pinned Stage 1 scripts in dependency order and creates an
 * off-screen Blockly workspace. All assets come from the local vendor tree.
 */
function createJsdomRuntime({ verbose = false } = {}) {
  assertVendor();
  let jsdom;
  try {
    jsdom = require('jsdom');
  } catch (err) {
    throw new Error(`jsdom is not installed (${err.message})`);
  }
  const { JSDOM, VirtualConsole } = jsdom;

  const virtualConsole = verbose ? new VirtualConsole().sendTo(console) : new VirtualConsole();
  const dom = new JSDOM(
    '<!doctype html><html><head></head><body><div id="blocklyDiv"></div></body></html>',
    {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    }
  );
  const window = dom.window;
  if (!verbose) {
    window.console = quietConsole();
  }

  loadScripts(window, (code) => window.eval(code));

  return createBlocklyRuntime(window, {
    name: 'jsdom',
    closeDom: () => window.close(),
  });
}

module.exports = {
  createLinkedomRuntime,
  createJsdomRuntime,
  installDomShims,
  preflightBkyXml,
  MUTATION_REQUIRED_BLOCKS,
};
