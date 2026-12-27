'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseJavaProperties } = require('./properties');

// Buildserver project.properties keys that mirror app-level Form properties.
// Defaults come from the upstream buildserver Project.java; keeping them here
// lets validation detect a missing/incorrect project property before an APK is
// built from a screen whose runtime properties disagree with the generated
// Android resources and manifest.
const PROJECT_CONFIG_FIELDS = [
  {
    formProperty: 'Theme',
    key: 'theme',
    type: 'string',
    allScreens: true,
    defaultValue: 'Classic',
  },
  {
    formProperty: 'Sizing',
    key: 'sizing',
    type: 'string',
    defaultValue: 'Responsive',
  },
  {
    formProperty: 'ActionBar',
    key: 'actionbar',
    type: 'boolean',
    defaultValue: 'false',
  },
  {
    formProperty: 'PrimaryColor',
    key: 'color.primary',
    type: 'color',
    defaultValue: '#A5CF47',
  },
  {
    formProperty: 'PrimaryColorDark',
    key: 'color.primary.dark',
    type: 'color',
    defaultValue: '#41521C',
  },
  {
    formProperty: 'AccentColor',
    key: 'color.accent',
    type: 'color',
    defaultValue: '#00728A',
  },
  {
    formProperty: 'Icon',
    key: 'icon',
    type: 'string',
    defaultValue: '',
    allowEmpty: true,
  },
  {
    formProperty: 'AppName',
    key: 'aname',
    type: 'string',
    defaultValue: '',
    defaultFromProperties: (properties) => properties.name || 'AI2 App',
  },
  {
    formProperty: 'VersionCode',
    key: 'versioncode',
    type: 'string',
    defaultValue: '1',
  },
  {
    formProperty: 'VersionName',
    key: 'versionname',
    type: 'string',
    defaultValue: '1.0',
  },
  {
    formProperty: 'AndroidMinSdk',
    key: 'androidminsdk',
    type: 'string',
    defaultValue: '14',
  },
  {
    formProperty: 'DefaultFileScope',
    key: 'defaultfilescope',
    type: 'string',
    defaultValue: 'App',
  },
];

function normalizeString(value) {
  return String(value == null ? '' : value).trim();
}

function normalizeBoolean(value) {
  const normalized = normalizeString(value).toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return 'true';
  }
  if (normalized === 'false' || normalized === '0') {
    return 'false';
  }
  return normalized;
}

function normalizeColor(value) {
  const raw = normalizeString(value);
  const short = raw.match(/^(?:&[Hh]|#)?([0-9A-Fa-f]{3})$/);
  if (short) {
    const expanded = short[1]
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  const match = raw.match(/^(?:&[Hh]|#)?([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/);
  if (match) {
    // Buildserver themes ignore alpha; compare and store the RGB portion.
    return `#${match[1].slice(-6).toUpperCase()}`;
  }
  return raw.toUpperCase();
}

function normalizeFieldValue(field, value) {
  if (field.type === 'boolean') {
    return normalizeBoolean(value);
  }
  if (field.type === 'color') {
    return normalizeColor(value);
  }
  return normalizeString(value);
}

function hasExplicitValue(formProperties, field) {
  if (
    !formProperties ||
    !Object.prototype.hasOwnProperty.call(formProperties, field.formProperty)
  ) {
    return false;
  }
  const value = formProperties[field.formProperty];
  if (value === undefined || value === null) {
    return false;
  }
  if (!field.allowEmpty && normalizeString(value) === '') {
    return false;
  }
  return true;
}

function effectiveProjectConfig(properties) {
  const source = properties || {};
  const effective = {};
  for (const field of PROJECT_CONFIG_FIELDS) {
    let value;
    if (Object.prototype.hasOwnProperty.call(source, field.key)) {
      value = source[field.key];
    } else if (field.defaultFromProperties) {
      value = field.defaultFromProperties(source);
    } else {
      value = field.defaultValue;
    }
    effective[field.key] = normalizeFieldValue(field, value);
  }
  return effective;
}

function getScreenTheme(formProperties) {
  if (!formProperties) {
    return null;
  }
  const value = normalizeString(formProperties.Theme);
  return value || null;
}

function getMainScreenName(properties) {
  const main = normalizeString(properties && properties.main);
  if (!main) {
    return null;
  }
  const dot = main.lastIndexOf('.');
  return dot === -1 ? main : main.slice(dot + 1);
}

function findProjectProperties(projectRoot) {
  if (!projectRoot) {
    return null;
  }
  for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
    const candidate = path.join(projectRoot, rel);
    try {
      if (fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {
      // Try the next candidate.
    }
  }
  return null;
}

function readProjectProperties(projectRoot) {
  const propertiesPath = findProjectProperties(projectRoot);
  if (!propertiesPath) {
    return { propertiesPath: null, properties: {}, mainScreenName: null };
  }
  const properties = parseJavaProperties(fs.readFileSync(propertiesPath, 'utf8'));
  return {
    propertiesPath,
    properties,
    mainScreenName: getMainScreenName(properties),
  };
}

function projectConfigErrors(options) {
  const {
    formProperties,
    properties,
    screenLabel,
    propertiesLabel = 'project.properties',
    mainScreen = false,
  } = options;
  const effective = effectiveProjectConfig(properties);
  const errors = [];
  for (const field of PROJECT_CONFIG_FIELDS) {
    if (!field.allScreens && !mainScreen) {
      continue;
    }
    if (!hasExplicitValue(formProperties, field)) {
      continue;
    }
    const raw = formProperties[field.formProperty];
    const screenValue = normalizeFieldValue(field, raw);
    const projectValue = effective[field.key];
    if (screenValue === projectValue) {
      continue;
    }
    errors.push(
      `${screenLabel}: screen ${field.formProperty} "${normalizeString(raw)}" does not match ` +
        `project.properties ${field.key} "${projectValue}" (${propertiesLabel}). ` +
        `Set ${field.key}=${screenValue} in project.properties or use ` +
        `${field.formProperty}: "${projectValue}" in the screen.`
    );
  }
  return errors;
}

function projectConfigUpdates(formProperties, options = {}) {
  const includeTheme = options.includeTheme !== false;
  const updates = {};
  for (const field of PROJECT_CONFIG_FIELDS) {
    if (!includeTheme && field.formProperty === 'Theme') {
      continue;
    }
    if (!hasExplicitValue(formProperties, field)) {
      continue;
    }
    updates[field.key] = normalizeFieldValue(field, formProperties[field.formProperty]);
  }
  return updates;
}

function setProjectProperties(propertiesPath, updates) {
  const entries = Object.entries(updates || {}).filter(
    ([, value]) => value !== undefined && value !== null
  );
  if (entries.length === 0) {
    return { changed: false, propertiesPath };
  }
  // Validate every update before touching the file. A value such as
  // "MyApp\nmain=..." would otherwise inject extra properties (and a key
  // containing a newline would corrupt the file), while a failure midway
  // could leave the original file untouched but the operation half-done.
  const validated = entries.map(([key, value]) => {
    if (typeof key !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
      throw new Error(
        `Invalid project.properties key ${JSON.stringify(key)}: expected letters, digits, ` +
          'underscores, dots, or hyphens'
      );
    }
    const text = String(value);
    if (/[\x00-\x1f\x7f]/.test(text)) {
      throw new Error(
        `Invalid project.properties value for "${key}": newline, carriage return, NUL, ` +
          'and other control characters are not allowed'
      );
    }
    return [key, text];
  });
  const before = fs.readFileSync(propertiesPath, 'utf8');
  const eol = before.includes('\r\n') ? '\r\n' : '\n';
  const lines = before.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  const pending = new Map(validated);
  const next = lines.map((line) => {
    const match = line.match(/^\s*([^#!\s][^=]*?)\s*=/);
    if (!match) {
      return line;
    }
    const key = match[1].trim();
    if (!pending.has(key)) {
      return line;
    }
    const value = pending.get(key);
    pending.delete(key);
    return `${key}=${value}`;
  });
  for (const [key, value] of pending) {
    next.push(`${key}=${value}`);
  }
  const after = next.length > 0 ? `${next.join(eol)}${eol}` : '';
  if (after === before) {
    return { changed: false, propertiesPath };
  }
  // Write to a sibling temp file and atomically replace, so a crash or full
  // disk cannot leave a truncated project.properties behind.
  const tempPath = path.join(
    path.dirname(propertiesPath),
    `.${path.basename(propertiesPath)}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  );
  try {
    fs.writeFileSync(tempPath, after, 'utf8');
    fs.renameSync(tempPath, propertiesPath);
  } catch (err) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch (_) {
      // Best-effort cleanup of the temp file.
    }
    throw err;
  }
  return { changed: true, propertiesPath };
}

function syncProjectConfig(projectRoot, updates) {
  const propertiesPath = findProjectProperties(projectRoot);
  if (!propertiesPath) {
    return { changed: false, propertiesPath: null };
  }
  return setProjectProperties(propertiesPath, updates);
}

module.exports = {
  PROJECT_CONFIG_FIELDS,
  normalizeColor,
  normalizeBoolean,
  normalizeFieldValue,
  effectiveProjectConfig,
  getScreenTheme,
  getMainScreenName,
  findProjectProperties,
  readProjectProperties,
  projectConfigErrors,
  projectConfigUpdates,
  setProjectProperties,
  syncProjectConfig,
};
