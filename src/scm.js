'use strict';

// MIT App Inventor form files (.scm) are not plain JSON. They are a wrapper
// parsed by upstream FormPropertiesAnalyzer:
//   #|
//   $JSON
//   <json object>
//   |#
// The analyzer normalizes CRLF, finds the *last* "#|\n$JSON\n" prefix and the
// *last* "\n|#" suffix, and parses the enclosed text as JSON.

const PREFIX = '#|\n$JSON\n';
const SUFFIX = '\n|#';

function parseScm(source) {
  if (typeof source !== 'string') {
    throw new TypeError('parseScm expects the .scm file contents as a string');
  }
  const normalized = source.replace(/\r\n/g, '\n');
  const start = normalized.lastIndexOf(PREFIX);
  if (start === -1) {
    throw new Error('Invalid .scm file: missing "#|\\n$JSON\\n" header');
  }
  const end = normalized.lastIndexOf(SUFFIX);
  if (end === -1 || end < start + PREFIX.length) {
    throw new Error('Invalid .scm file: missing "\\n|#" footer');
  }
  const jsonText = normalized.slice(start + PREFIX.length, end);

  let formObject;
  try {
    formObject = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid .scm file: JSON payload could not be parsed (${err.message})`);
  }

  if (!formObject || typeof formObject !== 'object' || Array.isArray(formObject)) {
    throw new Error('Invalid .scm file: JSON payload must be an object');
  }
  if (!formObject.Properties || typeof formObject.Properties !== 'object') {
    throw new Error('Invalid .scm file: missing Properties object');
  }
  const properties = formObject.Properties;
  if (typeof properties.$Name !== 'string' || properties.$Name.length === 0) {
    throw new Error('Invalid .scm file: missing Properties.$Name');
  }
  if (typeof properties.$Type !== 'string' || properties.$Type.length === 0) {
    throw new Error('Invalid .scm file: missing Properties.$Type');
  }
  if (properties.$Type !== 'Form') {
    throw new Error(
      `Invalid .scm file: Properties.$Type must be "Form" (found "${properties.$Type}")`
    );
  }

  const components = collectComponents(properties);
  return {
    jsonText,
    formObject,
    formName: properties.$Name,
    components,
  };
}

function collectComponents(properties) {
  const result = [];
  function walk(component) {
    if (!component || typeof component !== 'object') {
      return;
    }
    if (typeof component.$Name !== 'string' || typeof component.$Type !== 'string') {
      throw new Error('Invalid .scm file: component entry is missing $Name or $Type');
    }
    result.push({
      uuid: component.Uuid != null ? String(component.Uuid) : undefined,
      name: component.$Name,
      type: component.$Type,
      version: component.$Version != null ? String(component.$Version) : undefined,
    });
    if (Array.isArray(component.$Components)) {
      for (const child of component.$Components) {
        walk(child);
      }
    }
  }
  walk(properties);
  return result;
}

module.exports = { PREFIX, SUFFIX, parseScm, collectComponents };
