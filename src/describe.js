'use strict';

const fs = require('fs');
const path = require('path');
const { VENDOR_DIR } = require('./upstream');

const SIMPLE_COMPONENTS_PATH = path.join(VENDOR_DIR, 'simple_components.json');
let cachedComponents = null;

function loadComponents() {
  if (!cachedComponents) {
    cachedComponents = JSON.parse(fs.readFileSync(SIMPLE_COMPONENTS_PATH, 'utf8'));
  }
  return cachedComponents;
}

function listComponents(externalComponents = []) {
  const builtIn = loadComponents();
  const combined = [...builtIn];
  for (const component of externalComponents || []) {
    if (!component || typeof component.name !== 'string') {
      continue;
    }
    const existing = combined.findIndex((candidate) => candidate.name === component.name);
    if (existing === -1) {
      combined.push(component);
    } else {
      combined[existing] = component;
    }
  }
  return combined
    .map((component) => ({
      name: component.name,
      version: String(component.version),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function findComponent(name, externalComponents = []) {
  if (typeof name !== 'string' || name.length === 0) {
    return null;
  }
  const builtIn = loadComponents();
  const combined = [...builtIn];
  for (const component of externalComponents || []) {
    if (!component || typeof component.name !== 'string') {
      continue;
    }
    const existing = combined.findIndex((candidate) => candidate.name === component.name);
    if (existing === -1) {
      combined.push(component);
    } else {
      combined[existing] = component;
    }
  }
  const components = combined;
  const exact = components.find((component) => component.name === name);
  if (exact) {
    return exact;
  }
  const folded = name.toLowerCase();
  const matches = components.filter((component) => component.name.toLowerCase() === folded);
  return matches.length === 1 ? matches[0] : null;
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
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
      default:
        return char;
    }
  });
}

function normalizeText(value) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
}

function formatParams(params) {
  return (params || [])
    .map((param) => `${param.name}: ${param.type || 'any'}`)
    .join(', ');
}

function preferredUsable(items, preferredNames, predicate) {
  const usable = (items || []).filter(
    (item) => item && item.deprecated !== 'true' && (!predicate || predicate(item))
  );
  for (const name of preferredNames) {
    const found = usable.find((item) => item.name === name);
    if (found) {
      return found;
    }
  }
  return usable[0] || null;
}

function instanceName(component) {
  return component.name === 'Form' ? 'Screen1' : `${component.name}1`;
}

function eventSnippet(component, event) {
  const instance = instanceName(component);
  return [
    `<block type="component_event" id="${escapeXml(instance)}_${escapeXml(event.name)}_event">`,
    `  <mutation component_type="${escapeXml(component.name)}" is_generic="false" instance_name="${escapeXml(instance)}" event_name="${escapeXml(event.name)}"></mutation>`,
    `  <field name="COMPONENT_SELECTOR">${escapeXml(instance)}</field>`,
    '  <statement name="DO"></statement>',
    '</block>',
  ].join('\n');
}

function methodSnippet(component, method) {
  const instance = instanceName(component);
  const lines = [
    `<block type="component_method" id="${escapeXml(instance)}_${escapeXml(method.name)}_method">`,
    `  <mutation component_type="${escapeXml(component.name)}" is_generic="false" instance_name="${escapeXml(instance)}" method_name="${escapeXml(method.name)}"></mutation>`,
    `  <field name="COMPONENT_SELECTOR">${escapeXml(instance)}</field>`,
  ];
  const params = method.params || [];
  for (let index = 0; index < params.length; index++) {
    lines.push(`  <value name="ARG${index}"></value>`);
  }
  lines.push('</block>');
  return lines.join('\n');
}

function propertySnippet(component, property, mode) {
  const instance = instanceName(component);
  const lines = [
    `<block type="component_set_get" id="${escapeXml(instance)}_${escapeXml(property.name)}_${mode}">`,
    `  <mutation component_type="${escapeXml(component.name)}" set_or_get="${mode}" property_name="${escapeXml(property.name)}" is_generic="false" instance_name="${escapeXml(instance)}"></mutation>`,
    `  <field name="COMPONENT_SELECTOR">${escapeXml(instance)}</field>`,
    `  <field name="PROP">${escapeXml(property.name)}</field>`,
  ];
  if (mode === 'set') {
    lines.push('  <value name="VALUE"></value>');
  }
  lines.push('</block>');
  return lines.join('\n');
}

function componentReferenceSnippet(component) {
  const instance = instanceName(component);
  return [
    `<block type="component_component_block" id="${escapeXml(instance)}_component">`,
    `  <mutation component_type="${escapeXml(component.name)}" instance_name="${escapeXml(instance)}"></mutation>`,
    `  <field name="COMPONENT_SELECTOR">${escapeXml(instance)}</field>`,
    '</block>',
  ].join('\n');
}

function formatComponentList(externalComponents = []) {
  const components = listComponents(externalComponents);
  const lines = [`Available components (${components.length}):`];
  for (const component of components) {
    lines.push(`${component.name}  $Version ${component.version}`);
  }
  lines.push('Run "ai2cli describe <ComponentName>" for properties, events, methods, and .bky snippets.');
  return lines.join('\n');
}

function formatComponentDescriptor(component, options = {}) {
  const lines = [];
  const instance = instanceName(component);
  lines.push(`${component.name}  $Version ${component.version}`);
  if (component.type) {
    lines.push(`  runtime type: ${component.type}`);
  }
  if (component.categoryString) {
    lines.push(`  category: ${component.categoryString}`);
  }
  if (component.nonVisible !== undefined) {
    lines.push(`  non-visible: ${component.nonVisible === 'true'}`);
  }
  const description = normalizeText(component.helpString);
  if (description) {
    lines.push(`  description: ${description}`);
  }

  if (options.dsl) {
    lines.push('  .ai2 properties:');
    const dslProperties = component.properties || [];
    if (dslProperties.length === 0) {
      lines.push('    (none)');
    } else {
      for (const property of dslProperties) {
        lines.push(
          `    ${property.name}: ${property.editorType || 'string'}  default=${JSON.stringify(
            property.defaultValue == null ? '' : String(property.defaultValue)
          )}`
        );
      }
    }

    lines.push('  .ai2 block properties:');
    const dslBlockProperties = component.blockProperties || [];
    if (dslBlockProperties.length === 0) {
      lines.push('    (none)');
    } else {
      for (const property of dslBlockProperties) {
        const parts = [
          `    ${instance}.${property.name}`,
          `rw=${property.rw || 'read-write'}`,
          `type=${property.type || 'any'}`,
        ];
        if (property.deprecated === 'true') {
          parts.push('deprecated=true');
        }
        lines.push(parts.join('  '));
      }
    }

    lines.push('  .ai2 events:');
    const dslEvents = component.events || [];
    if (dslEvents.length === 0) {
      lines.push('    (none)');
    } else {
      for (const event of dslEvents) {
        const deprecated = event.deprecated === 'true' ? ' [deprecated]' : '';
        lines.push(
          `    when ${instance}.${event.name}(${formatParams(event.params)}) { ... }${deprecated}`
        );
      }
    }

    lines.push('  .ai2 methods:');
    const dslMethods = component.methods || [];
    if (dslMethods.length === 0) {
      lines.push('    (none)');
    } else {
      for (const method of dslMethods) {
        const returns = method.returnType ? ` -> ${method.returnType}` : '';
        const deprecated = method.deprecated === 'true' ? ' [deprecated]' : '';
        lines.push(
          `    call ${instance}.${method.name}(${formatParams(method.params)})${returns}${deprecated}`
        );
      }
    }

    lines.push('  .ai2 component reference:');
    lines.push(`    ${instance}`);
    return lines.join('\n');
  }

  lines.push('  .scm properties:');
  const properties = component.properties || [];
  if (properties.length === 0) {
    lines.push('    (none)');
  } else {
    for (const property of properties) {
      lines.push(
        `    ${property.name}  type=${property.editorType || 'string'}  default=${JSON.stringify(
          property.defaultValue == null ? '' : String(property.defaultValue)
        )}`
      );
    }
  }

  lines.push('  block properties:');
  const blockProperties = component.blockProperties || [];
  if (blockProperties.length === 0) {
    lines.push('    (none)');
  } else {
    for (const property of blockProperties) {
      const parts = [
        `    ${property.name}`,
        `rw=${property.rw || 'read-write'}`,
        `type=${property.type || 'any'}`,
      ];
      if (property.helper && property.helper.type) {
        parts.push(`helper=${property.helper.type}`);
      }
      if (property.deprecated === 'true') {
        parts.push('deprecated=true');
      }
      lines.push(parts.join('  '));
    }
  }

  lines.push('  events:');
  const events = component.events || [];
  if (events.length === 0) {
    lines.push('    (none)');
  } else {
    for (const event of events) {
      const suffix = event.description ? ` - ${normalizeText(event.description)}` : '';
      const deprecated = event.deprecated === 'true' ? ' [deprecated]' : '';
      lines.push(`    ${event.name}(${formatParams(event.params)})${deprecated}${suffix}`);
    }
  }

  lines.push('  methods:');
  const methods = component.methods || [];
  if (methods.length === 0) {
    lines.push('    (none)');
  } else {
    for (const method of methods) {
      const returns = method.returnType ? ` -> ${method.returnType}` : '';
      const suffix = method.description ? ` - ${normalizeText(method.description)}` : '';
      const deprecated = method.deprecated === 'true' ? ' [deprecated]' : '';
      lines.push(`    ${method.name}(${formatParams(method.params)})${returns}${deprecated}${suffix}`);
    }
  }

  if (options.noSnippets) {
    return lines.join('\n');
  }

  lines.push('  .bky mutation snippets:');
  const firstEvent = preferredUsable(component.events, ['Click', 'Timer', 'TextChanged', 'Initialize']);
  if (firstEvent) {
    lines.push('  component_event:');
    lines.push(eventSnippet(component, firstEvent));
  }
  const firstMethod = preferredUsable(component.methods, [
    'FormatTime',
    'Now',
    'SystemTime',
    'Start',
    'Show',
    'Open',
    'RequestFocus',
  ]);
  if (firstMethod) {
    lines.push('  component_method:');
    lines.push(methodSnippet(component, firstMethod));
  }
  const preferredProperties = ['Text', 'Title', 'Value', 'Items', 'Enabled', 'Visible'];
  const getProperty = preferredUsable(
    component.blockProperties,
    preferredProperties,
    (property) => property.rw === 'read-write' || property.rw === 'read-only'
  );
  const setProperty = preferredUsable(
    component.blockProperties,
    preferredProperties,
    (property) => property.rw === 'read-write' || property.rw === 'write-only'
  );
  if (getProperty) {
    lines.push('  component_set_get (get):');
    lines.push(propertySnippet(component, getProperty, 'get'));
  }
  if (setProperty) {
    lines.push('  component_set_get (set):');
    lines.push(propertySnippet(component, setProperty, 'set'));
  }
  lines.push('  component_component_block:');
  lines.push(componentReferenceSnippet(component));

  return lines.join('\n');
}

module.exports = {
  SIMPLE_COMPONENTS_PATH,
  loadComponents,
  listComponents,
  findComponent,
  formatComponentList,
  formatComponentDescriptor,
  eventSnippet,
  methodSnippet,
  propertySnippet,
  componentReferenceSnippet,
};
