'use strict';

// SCM (designer form JSON) UI emission.

const { PREFIX, SUFFIX } = require('../scm');
const { COMPONENT_NAME_RE, fail, suggestionSuffix } = require('./shared');
const {
  allowedScmProperties,
  scmPropertyValue,
  createUuidFactory,
} = require('./registry');

function emitScreenUi(screenDecl, context) {
  const { registry, screenName, label } = context;
  const componentsMap = registry.components;
  const formDescriptor = componentsMap.get('Form');
  if (!formDescriptor) {
    fail(
      label,
      screenDecl.line,
      screenDecl.col,
      'Vendored component metadata has no Form descriptor'
    );
  }

  const CANVAS_CHILDREN = new Set(['Ball', 'ImageSprite']);
  const MAP_CHILDREN = new Set([
    'Marker',
    'Circle',
    'LineString',
    'Polygon',
    'Rectangle',
    'FeatureCollection',
  ]);
  const CHART_CHILDREN = new Set(['ChartData2D', 'Trendline']);
  // Existing examples and regression fixtures nest TinyDB/Web inside layouts;
  // other non-visible components must stay as flat Form/Screen children.
  const LEGACY_NESTED_NONVISIBLE = new Set(['TinyDB', 'Web']);

  function validateChildPlacement(parent, childNode, childDescriptor) {
    const childType = childNode.type;
    const parentType = parent.type;
    if (parentType === 'Form' || parentType === 'Screen') {
      return;
    }
    if (parent.descriptor && parent.descriptor.categoryString === 'LAYOUT') {
      if (
        childDescriptor.nonVisible === 'true' &&
        !LEGACY_NESTED_NONVISIBLE.has(childType)
      ) {
        fail(
          label,
          childNode.line,
          childNode.col,
          `Non-visible component "${childType}" cannot be nested inside layout "${parent.name}" (type ${parentType}); declare it as a direct child of the screen/Form`
        );
      }
      return;
    }
    if (parentType === 'Canvas') {
      if (!CANVAS_CHILDREN.has(childType)) {
        fail(
          label,
          childNode.line,
          childNode.col,
          `Component "${childType}" cannot be nested inside Canvas "${parent.name}" (allowed children: Ball, ImageSprite)`
        );
      }
      return;
    }
    if (parentType === 'Map' || parentType === 'FeatureCollection') {
      if (!MAP_CHILDREN.has(childType)) {
        fail(
          label,
          childNode.line,
          childNode.col,
          `Component "${childType}" cannot be nested inside ${parentType} "${parent.name}" (allowed children: ${[
            ...MAP_CHILDREN,
          ].join(', ')})`
        );
      }
      return;
    }
    if (parentType === 'Chart') {
      if (!CHART_CHILDREN.has(childType)) {
        fail(
          label,
          childNode.line,
          childNode.col,
          `Component "${childType}" cannot be nested inside Chart "${parent.name}" (allowed children: ChartData2D, Trendline)`
        );
      }
      return;
    }
    fail(
      label,
      childNode.line,
      childNode.col,
      `Component "${parent.name}" (type ${parentType}) is not a container and cannot have child components (found "${childType}")`
    );
  }

  const explicitNames = new Map();
  const usedNames = new Set([screenName]);
  const pendingComponentRefs = [];

  function scanExplicit(list) {
    for (const node of list) {
      if (node.type === '__spacer__') {
        continue;
      }
      const nameProp = (node.props || []).find((p) => p.key === 'Name');
      if (nameProp) {
        if (nameProp.value.kind !== 'string') {
          fail(label, nameProp.line, nameProp.col, '"Name" must be a string');
        }
        const name = nameProp.value.value;
        if (!COMPONENT_NAME_RE.test(name)) {
          fail(
            label,
            nameProp.line,
            nameProp.col,
            `Invalid component Name ${JSON.stringify(name)}: use a letter followed by letters, digits, or underscores`
          );
        }
        if (name === screenName) {
          fail(
            label,
            nameProp.line,
            nameProp.col,
            `Component Name ${JSON.stringify(name)} conflicts with the screen name`
          );
        }
        if (explicitNames.has(name)) {
          const first = explicitNames.get(name);
          fail(
            label,
            nameProp.line,
            nameProp.col,
            `Duplicate component name "${name}" (first defined at ${first.line}:${first.col})`
          );
        }
        explicitNames.set(name, { line: nameProp.line, col: nameProp.col });
        usedNames.add(name);
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        scanExplicit(node.children);
      }
    }
  }
  scanExplicit(screenDecl.components || []);

  const counters = new Map();
  function allocName(base) {
    let n = counters.get(base) || 1;
    while (usedNames.has(`${base}${n}`)) {
      n++;
    }
    const name = `${base}${n}`;
    counters.set(base, n + 1);
    usedNames.add(name);
    explicitNames.set(name, { line: screenDecl.line, col: screenDecl.col });
    return name;
  }

  const uuidFor = createUuidFactory(screenName);
  const componentInfo = new Map();

  function buildComponent(node, parent) {
    if (node.type === '__spacer__') {
      const descriptor = componentsMap.get('Label');
      if (!descriptor) {
        fail(label, node.line, node.col, 'Vendored simple_components.json has no Label descriptor for spacer');
      }
      validateChildPlacement(parent, node, descriptor);
      const size = node.size == null ? '8' : node.size;
      if (!/^\d+$/.test(size) || Number(size) < 1) {
        fail(
          label,
          node.line,
          node.col,
          `spacer(size) requires a positive integer (found ${JSON.stringify(size)})`
        );
      }
      const name = allocName('Spacer');
      const obj = {
        $Name: name,
        $Type: 'Label',
        $Version: String(descriptor.version),
        Uuid: uuidFor(`component:${name}`),
        Text: '',
        Height: size,
        HasMargins: 'False',
        BackgroundColor: '&H00FFFFFF',
        FontSize: '1.0',
      };
      componentInfo.set(name, {
        name,
        type: 'Label',
        descriptor,
        line: node.line,
        col: node.col,
      });
      return obj;
    }

    if (node.type === 'Form') {
      fail(
        label,
        node.line,
        node.col,
        'Form cannot be declared as a component; declare screen properties in the "screen" declaration'
      );
    }
    const descriptor = componentsMap.get(node.type);
    if (!descriptor) {
      fail(
        label,
        node.line,
        node.col,
        `Unknown component type "${node.type}". Run "ai2cli describe" to list available components` +
          suggestionSuffix(node.type, componentsMap.keys()) +
          (registry.externalErrors && registry.externalErrors.length
            ? ` (external component errors: ${registry.externalErrors.join('; ')})`
            : '')
      );
    }
    validateChildPlacement(parent, node, descriptor);
    const allowed = allowedScmProperties(descriptor);
    const props = {};
    let explicitName = null;
    for (const prop of node.props || []) {
      if (prop.key === 'Name') {
        if (prop.value.kind !== 'string' || !COMPONENT_NAME_RE.test(prop.value.value)) {
          fail(label, prop.line, prop.col, `Invalid component Name for ${node.type}`);
        }
        explicitName = prop.value.value;
        continue;
      }
      if (!allowed.has(prop.key)) {
        fail(
          label,
          prop.line,
          prop.col,
          `Unknown property "${prop.key}" on component type "${node.type}"` +
            suggestionSuffix(prop.key, [...allowed])
        );
      }
      props[prop.key] = scmPropertyValue(
        prop.value,
        descriptor,
        prop.key,
        label,
        prop.line,
        prop.col,
        {
          onComponentReference: (reference) =>
            pendingComponentRefs.push({
              ...reference,
              ownerType: node.type,
              line: prop.line,
              col: prop.col,
            }),
        }
      );
    }
    const name = explicitName || allocName(node.type);
    const obj = {
      $Name: name,
      $Type: node.type,
      $Version: String(descriptor.version),
      Uuid: uuidFor(`component:${name}`),
      ...props,
    };
    componentInfo.set(name, {
      name,
      type: node.type,
      descriptor,
      line: node.line,
      col: node.col,
    });
    if (node.children && node.children.length > 0) {
      obj.$Components = node.children.map((child) =>
        buildComponent(child, { type: node.type, name, descriptor })
      );
    }
    return obj;
  }

  const componentObjects = (screenDecl.components || []).map((node) =>
    buildComponent(node, { type: 'Form', name: screenName, descriptor: formDescriptor })
  );
  const formAllowed = allowedScmProperties(formDescriptor);
  const formProps = {};
  let title = null;
  for (const prop of screenDecl.props || []) {
    if (!formAllowed.has(prop.key)) {
      fail(
        label,
        prop.line,
        prop.col,
        `Unknown property "${prop.key}" on screen (Form)` +
          suggestionSuffix(prop.key, [...formAllowed])
      );
    }
    const value = scmPropertyValue(
      prop.value,
      formDescriptor,
      prop.key,
      label,
      prop.line,
      prop.col,
      {
        onComponentReference: (reference) =>
          pendingComponentRefs.push({
            ...reference,
            ownerType: 'Form',
            line: prop.line,
            col: prop.col,
          }),
      }
    );
    if (prop.key === 'Title') {
      title = value;
    } else {
      formProps[prop.key] = value;
    }
  }
  const properties = {
    $Name: screenName,
    $Type: 'Form',
    $Version: String(registry.metadata.formVersion),
    Uuid: uuidFor('form'),
    Title: title == null ? screenName : title,
    ...formProps,
    $Components: componentObjects,
  };
  const formObject = {
    YaVersion: String(registry.metadata.yaVersion),
    Source: 'Form',
    Properties: properties,
  };
  componentInfo.set(screenName, {
    name: screenName,
    type: 'Form',
    descriptor: formDescriptor,
    line: screenDecl.line,
    col: screenDecl.col,
  });

  function componentTypeMatches(actualType, expectedTypeName) {
    if (actualType === expectedTypeName) return true;
    if (
      (expectedTypeName === 'Form' || expectedTypeName === 'Screen') &&
      actualType === 'Form'
    ) {
      return true;
    }
    return false;
  }

  for (const reference of pendingComponentRefs) {
    const typeSuffix = reference.expectedTypeName
      ? ` of type ${reference.expectedTypeName}`
      : '';
    if (!reference.value) {
      fail(
        label,
        reference.line,
        reference.col,
        `Property "${reference.propName}" on ${reference.ownerType} requires a component name${typeSuffix}`
      );
    }
    const target = componentInfo.get(reference.value);
    if (!target) {
      fail(
        label,
        reference.line,
        reference.col,
        `Property "${reference.propName}" on ${reference.ownerType} references unknown component "${reference.value}"${
          reference.expectedTypeName ? ` (expected type ${reference.expectedTypeName})` : ''
        }` +
          suggestionSuffix(reference.value, componentInfo.keys())
      );
    }
    if (
      reference.expectedTypeName &&
      !componentTypeMatches(target.type, reference.expectedTypeName)
    ) {
      fail(
        label,
        reference.line,
        reference.col,
        `Property "${reference.propName}" on ${reference.ownerType} must reference a component of type ${reference.expectedTypeName}, but "${reference.value}" is type ${target.type}`
      );
    }
  }

  return { formObject, componentInfo };
}

function renderScm(formObject) {
  return `${PREFIX}${JSON.stringify(formObject)}${SUFFIX}`;
}

module.exports = {
  emitScreenUi,
  renderScm,
};
