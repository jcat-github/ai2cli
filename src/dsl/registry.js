'use strict';

// Component metadata registry and SCM property value helpers.

const crypto = require('crypto');

const { loadComponents } = require('../describe');
const { loadScaffoldMetadata } = require('../scaffold');
const { loadExternalComponents } = require('../extensions');
const {
  parseColorString,
  argbHexToScm,
  dimensionValueError,
  fail,
} = require('./shared');

const NUMERIC_EDITOR_TYPES = new Set([
  'integer',
  'non_negative_integer',
  'float',
  'non_negative_float',
  'latitude',
  'longitude',
  'sensor_dist_interval',
  'sensor_time_interval',
  'unit_coordinate',
]);
const INTEGER_EDITOR_TYPES = new Set(['integer', 'non_negative_integer']);
const NON_NEGATIVE_EDITOR_TYPES = new Set(['non_negative_integer', 'non_negative_float']);
const BOOLEAN_EDITOR_TYPES = new Set(['boolean', 'visibility']);
const NUMERIC_STRING_RE = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;

function loadComponentRegistry(projectRoot, options = {}) {
  const metadata = loadScaffoldMetadata(options);
  const components = new Map();
  for (const component of loadComponents()) {
    components.set(component.name, component);
  }
  let external = { components: [], errors: [] };
  if (projectRoot) {
    external = loadExternalComponents(projectRoot);
  }
  for (const component of external.components || []) {
    components.set(component.name, component);
  }
  return { metadata, components, externalErrors: external.errors || [] };
}

function allowedScmProperties(descriptor) {
  const names = new Set();
  for (const prop of descriptor.properties || []) {
    if (prop && typeof prop.name === 'string') {
      names.add(prop.name);
    }
  }
  for (const prop of descriptor.blockProperties || []) {
    if (
      prop &&
      typeof prop.name === 'string' &&
      (prop.rw || 'read-write') === 'read-write'
    ) {
      names.add(prop.name);
    }
  }
  return names;
}

function convertColorHex(hex, label, line, col) {
  const normalized = String(hex).toUpperCase();
  if (!/^(?:[0-9A-F]{6}|[0-9A-F]{8})$/.test(normalized)) {
    fail(label, line, col, `Invalid color literal #${hex}`);
  }
  return normalized.length === 6 ? `&HFF${normalized}` : `&H${normalized}`;
}

function isColorProperty(descriptor, propName) {
  const meta = scmPropertyMeta(descriptor, propName);
  return Boolean(meta.designerProp && meta.designerProp.editorType === 'color');
}

function scmPropertyMeta(descriptor, propName) {
  const designerProp = (descriptor.properties || []).find(
    (p) => p && p.name === propName
  );
  const blockProp = (descriptor.blockProperties || []).find(
    (p) => p && p.name === propName
  );
  return { designerProp, blockProp };
}

const COMPONENT_TYPE_NAME_RE = /^[A-Z][A-Za-z0-9_]*$/;

// Identify properties that hold a component reference. Most designer metadata
// spells this as `component:<FQCN>`, but legacy metadata also uses bare
// component type names (for example BluetoothClient) or custom editor types
// (for example chart_data_source) with a block property of type "component".
function componentReferenceInfo(descriptor, propName) {
  const meta = scmPropertyMeta(descriptor, propName);
  const editorType = meta.designerProp && meta.designerProp.editorType;
  const blockType = meta.blockProp && meta.blockProp.type;
  const isComponent =
    (typeof editorType === 'string' && editorType.startsWith('component:')) ||
    blockType === 'component';
  if (!isComponent) {
    return { isComponent: false, expectedTypeName: null };
  }
  let expectedTypeName = null;
  if (typeof editorType === 'string' && editorType.startsWith('component:')) {
    expectedTypeName = editorType.slice('component:'.length).split('.').pop() || null;
  } else if (
    typeof editorType === 'string' &&
    COMPONENT_TYPE_NAME_RE.test(editorType)
  ) {
    expectedTypeName = editorType;
  }
  return { isComponent: true, expectedTypeName };
}

function propertyFail(descriptor, propName, label, line, col, message) {
  const owner = descriptor.name || descriptor.type || 'component';
  fail(label, line, col, `Property "${propName}" on ${owner}: ${message}`);
}

function parseScmNumeric(value, descriptor, propName, label, line, col) {
  let raw;
  if (value.kind === 'number' || value.kind === 'string') {
    raw = String(value.value).trim();
  } else {
    propertyFail(
      descriptor,
      propName,
      label,
      line,
      col,
      `expected a number, found ${value.kind}`
    );
  }
  if (!NUMERIC_STRING_RE.test(raw)) {
    propertyFail(
      descriptor,
      propName,
      label,
      line,
      col,
      `expected a number, found ${JSON.stringify(value.value)}`
    );
  }
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) {
    propertyFail(
      descriptor,
      propName,
      label,
      line,
      col,
      `expected a finite number, found ${JSON.stringify(value.value)}`
    );
  }
  return { raw, numeric };
}

function scmColorValue(value, descriptor, propName, label, line, col) {
  if (value.kind === 'color') {
    if (!value.hex) {
      propertyFail(descriptor, propName, label, line, col, 'invalid color literal');
    }
    return argbHexToScm(value.hex);
  }
  if (value.kind === 'string') {
    const parsed = parseColorString(value.value);
    if (!parsed) {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `invalid color literal ${JSON.stringify(value.value)} (use #RRGGBB, #AARRGGBB, &HAARRGGBB, rgb(), or rgba())`
      );
    }
    return argbHexToScm(parsed);
  }
  if (value.kind === 'number') {
    const raw = String(value.value).trim();
    if (!/^[+-]?\d+$/.test(raw)) {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `expected an integer ARGB color, found ${JSON.stringify(value.value)}`
      );
    }
    const numeric = Number(raw);
    if (
      !Number.isSafeInteger(numeric) ||
      numeric < -2147483648 ||
      numeric > 4294967295
    ) {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `integer ARGB color ${JSON.stringify(value.value)} is out of range`
      );
    }
    const unsigned = numeric < 0 ? numeric + 4294967296 : numeric;
    return argbHexToScm(unsigned.toString(16).padStart(8, '0'));
  }
  propertyFail(
    descriptor,
    propName,
    label,
    line,
    col,
    `expected a color, found ${value.kind}`
  );
}

function scmBooleanValue(value, descriptor, propName, label, line, col) {
  if (value.kind === 'boolean') {
    return value.value ? 'True' : 'False';
  }
  if (value.kind === 'string') {
    const trimmed = value.value.trim();
    if (/^true$/i.test(trimmed)) return 'True';
    if (/^false$/i.test(trimmed)) return 'False';
  }
  propertyFail(
    descriptor,
    propName,
    label,
    line,
    col,
    `expected a boolean (true or false), found ${JSON.stringify(
      value.kind === 'string' || value.kind === 'number' ? value.value : value.kind
    )}`
  );
}

function scmPropertyValue(value, descriptor, propName, label, line, col, context = {}) {
  if (!value) {
    fail(label, line, col, 'Missing property value');
  }
  const meta = scmPropertyMeta(descriptor, propName);
  const editorType = meta.designerProp && meta.designerProp.editorType;
  const blockType = meta.blockProp && meta.blockProp.type;
  const componentRef = componentReferenceInfo(descriptor, propName);

  if (componentRef.isComponent) {
    if (value.kind !== 'string') {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `expected a component name string, found ${value.kind}`
      );
    }
    if (typeof context.onComponentReference === 'function') {
      context.onComponentReference({
        expectedTypeName: componentRef.expectedTypeName,
        value: value.value,
        propName,
      });
    }
    return value.value;
  }

  if (editorType === 'color' || (meta.designerProp && editorType === 'color')) {
    return scmColorValue(value, descriptor, propName, label, line, col);
  }
  if (
    (editorType && BOOLEAN_EDITOR_TYPES.has(editorType)) ||
    (!editorType && blockType === 'boolean')
  ) {
    return scmBooleanValue(value, descriptor, propName, label, line, col);
  }
  if (
    (editorType && NUMERIC_EDITOR_TYPES.has(editorType)) ||
    (!editorType && blockType === 'number')
  ) {
    const { raw, numeric } = parseScmNumeric(
      value,
      descriptor,
      propName,
      label,
      line,
      col
    );
    if (editorType && INTEGER_EDITOR_TYPES.has(editorType) && !Number.isInteger(numeric)) {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `expected an integer, found ${JSON.stringify(value.value)}`
      );
    }
    if (editorType && NON_NEGATIVE_EDITOR_TYPES.has(editorType) && numeric < 0) {
      propertyFail(
        descriptor,
        propName,
        label,
        line,
        col,
        `expected a non-negative number, found ${JSON.stringify(value.value)}`
      );
    }
    if (propName === 'Width' || propName === 'Height') {
      const dimensionError = dimensionValueError(propName, numeric);
      if (dimensionError) {
        propertyFail(descriptor, propName, label, line, col, dimensionError);
      }
    }
    return raw;
  }

  // String, text, textarea, asset, and enum-like properties. Numeric enum
  // values (e.g. AlignHorizontal: 2) are accepted and kept as strings.
  if (value.kind === 'string' || value.kind === 'number') {
    return String(value.value);
  }
  propertyFail(
    descriptor,
    propName,
    label,
    line,
    col,
    `expected a string or enum value, found ${value.kind}`
  );
}

function createUuidFactory(screenName) {
  const used = new Set();
  return (key) => {
    let salt = 0;
    while (true) {
      const digest = crypto
        .createHash('sha1')
        .update(`ai2cli:${screenName}:${key}:${salt}`)
        .digest();
      const value = String(digest.readInt32BE(0));
      if (!used.has(value)) {
        used.add(value);
        return value;
      }
      salt++;
    }
  };
}

module.exports = {
  loadComponentRegistry,
  allowedScmProperties,
  convertColorHex,
  isColorProperty,
  scmPropertyMeta,
  componentReferenceInfo,
  scmPropertyValue,
  createUuidFactory,
};
