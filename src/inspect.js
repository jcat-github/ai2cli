'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseScm } = require('./scm');
const { readJavaProperties } = require('./properties');
const { resolveProject } = require('./scaffold');
const { detectJava, detectAnt } = require('./tool-detect');
const { loadExternalComponents } = require('./extensions');
const { resolveToolchain, resolveCacheRoot, platformIdFor } = require('./toolchain');
const {
  VENDOR_DIR,
  BLOCKLY_VERSION,
  getScriptOrder,
} = require('./upstream');

const REPO_ROOT = path.resolve(__dirname, '..');
const COMPANION_PACKAGE = 'edu.mit.appinventor.aicompanion3';
const KEY_COMPONENT_PROPERTIES = ['Title', 'Text', 'Hint', 'Picture', 'Source'];

function safeStat(target) {
  try {
    return fs.lstatSync(target);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function firstLine(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
}

function findPropertiesUpward(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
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

function packageForScreen(propertiesPath, screenName) {
  if (!propertiesPath) {
    return null;
  }
  const properties = readJavaProperties(propertiesPath);
  if (!properties.main) {
    return null;
  }
  const lastDot = properties.main.lastIndexOf('.');
  if (lastDot === -1) {
    return null;
  }
  const packagePrefix = properties.main.slice(0, lastDot);
  const mainScreen = properties.main.slice(lastDot + 1);
  return mainScreen === screenName
    ? properties.main
    : `${packagePrefix}.${screenName}`;
}

function findDescendant(block, localName, predicate) {
  const nodes = Array.from(block.getElementsByTagName('*'));
  for (const node of nodes) {
    if (node.localName === localName && (!predicate || predicate(node))) {
      return node;
    }
  }
  return null;
}

function descendantText(block, localName, fieldName) {
  const node = findDescendant(
    block,
    localName,
    (candidate) => !fieldName || candidate.getAttribute('name') === fieldName
  );
  return node ? String(node.textContent || '').trim() : '';
}

function titleOrField(block, name) {
  return (
    descendantText(block, 'field', name) ||
    descendantText(block, 'title', name) ||
    ''
  );
}

function blockInfo(block) {
  const type = block.getAttribute('type') || 'unknown';
  if (type === 'component_event') {
    const mutation = findDescendant(
      block,
      'mutation',
      (node) => node.hasAttribute('event_name')
    );
    const instance =
      (mutation && mutation.getAttribute('instance_name')) ||
      titleOrField(block, 'COMPONENT_SELECTOR') ||
      '?';
    const event = (mutation && mutation.getAttribute('event_name')) || '?';
    const name = `${instance}.${event}`;
    return { kind: 'event', name, instance, event, summary: `event ${name}` };
  }
  const legacyEvent = type.match(/^(.+)_([A-Z][A-Za-z0-9_]*)$/);
  if (legacyEvent) {
    const name = `${legacyEvent[1]}.${legacyEvent[2]}`;
    return {
      kind: 'event',
      name,
      instance: legacyEvent[1],
      event: legacyEvent[2],
      summary: `event ${name}`,
    };
  }
  if (type === 'procedures_defnoreturn' || type === 'procedures_defreturn') {
    const name = titleOrField(block, 'NAME') || '?';
    return { kind: 'procedure', name, summary: `procedure ${name}` };
  }
  if (type === 'global_declaration') {
    const name = titleOrField(block, 'NAME') || titleOrField(block, 'VAR') || '?';
    return { kind: 'global', name, summary: `global ${name}` };
  }
  return { kind: 'block', name: type, summary: `block ${type}` };
}

function summarizeBlock(block) {
  return blockInfo(block).summary;
}

function readTopLevelBlocks(bkyPath, bkyContent) {
  if (bkyContent === undefined && !safeStat(bkyPath)) {
    return { missing: true, summaries: [], entries: [] };
  }
  const xml = bkyContent === undefined ? fs.readFileSync(bkyPath, 'utf8') : bkyContent;
  let dom;
  try {
    // Load jsdom lazily so routine validate/generate commands do not pay its
    // startup cost when only tree/inspect needs XML DOM parsing.
    const { JSDOM } = require('jsdom');
    dom = new JSDOM(xml, { contentType: 'text/xml' });
    const doc = dom.window.document;
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      throw new Error(firstLine(parserError.textContent) || 'XML parse error');
    }
    const root = doc.documentElement;
    if (!root || root.localName !== 'xml') {
      throw new Error('root element must be <xml>');
    }
    const entries = Array.from(root.children)
      .filter((node) => node.localName === 'block')
      .map(blockInfo);
    return {
      missing: false,
      summaries: entries.map((entry) => entry.summary),
      entries,
    };
  } finally {
    if (dom) {
      dom.window.close();
    }
  }
}

function formatComponentProperties(component) {
  const parts = [];
  for (const key of KEY_COMPONENT_PROPERTIES) {
    const value = component[key];
    if (typeof value === 'string' && value.trim() !== '') {
      parts.push(`${key}=${JSON.stringify(value)}`);
    }
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

function componentLines(component, depth, options = {}) {
  if (!component || typeof component !== 'object') {
    return [];
  }
  const level = depth - 1;
  if (Number.isInteger(options.maxDepth) && level > options.maxDepth) {
    return [];
  }
  const indent = '  '.repeat(depth);
  const props = options.showProps === false ? '' : formatComponentProperties(component);
  const lines = [
    `${indent}${component.$Name} (${component.$Type})${props}`,
  ];
  if (Array.isArray(component.$Components)) {
    if (Number.isInteger(options.maxDepth) && level >= options.maxDepth) {
      return lines;
    }
    for (const child of component.$Components) {
      lines.push(...componentLines(child, depth + 1, options));
    }
  }
  return lines;
}

function countComponents(component) {
  if (!component || typeof component !== 'object') {
    return 0;
  }
  let count = 1;
  if (Array.isArray(component.$Components)) {
    for (const child of component.$Components) {
      count += countComponents(child);
    }
  }
  return count;
}

function componentNode(component, depth, options) {
  if (!component || typeof component !== 'object') {
    return null;
  }
  if (Number.isInteger(options.maxDepth) && depth > options.maxDepth) {
    return null;
  }
  const node = { name: component.$Name, type: component.$Type };
  if (options.showProps !== false) {
    const properties = {};
    for (const key of KEY_COMPONENT_PROPERTIES) {
      if (typeof component[key] === 'string' && component[key].trim() !== '') {
        properties[key] = component[key];
      }
    }
    if (Object.keys(properties).length > 0) {
      node.properties = properties;
    }
  }
  if (
    Array.isArray(component.$Components) &&
    component.$Components.length > 0 &&
    (!Number.isInteger(options.maxDepth) || depth < options.maxDepth)
  ) {
    const children = component.$Components
      .map((child) => componentNode(child, depth + 1, options))
      .filter(Boolean);
    if (children.length > 0) {
      node.children = children;
    }
  }
  return node;
}

function collectScmFiles(sourceDir, rootDir) {
  const results = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.scm$/i.test(entry.name)) {
        results.push(full);
      }
    }
  }
  walk(sourceDir);
  return results.sort((a, b) => {
    const relA = path.relative(rootDir, a);
    const relB = path.relative(rootDir, b);
    return relA < relB ? -1 : relA > relB ? 1 : 0;
  });
}

function formatScreenSection(screen, options = {}) {
  const parsed = screen.parsed || parseScm(fs.readFileSync(screen.scmPath, 'utf8'));
  const lines = [];
  lines.push(
    screen.packageName
      ? `${screen.name} (${screen.packageName})`
      : `${screen.name}`
  );
  for (const line of componentLines(parsed.formObject.Properties, 1, options)) {
    lines.push(line);
  }
  const blocks = screen.blocks || readTopLevelBlocks(screen.bkyPath);
  if (blocks.missing) {
    lines.push(`  Blocks: missing ${path.basename(screen.bkyPath)}`);
  } else {
    lines.push(`  Blocks (${blocks.summaries.length} top-level):`);
    if (blocks.summaries.length === 0) {
      lines.push('    (none)');
    } else {
      for (const summary of blocks.summaries) {
        lines.push(`    ${summary}`);
      }
    }
  }
  return lines;
}

function groupEvents(entries, screenName) {
  const byEvent = new Map();
  for (const entry of entries) {
    if (entry.kind !== 'event') {
      continue;
    }
    const instance = entry.instance === screenName ? '' : entry.instance;
    if (!byEvent.has(entry.event)) {
      byEvent.set(entry.event, []);
    }
    const instances = byEvent.get(entry.event);
    if (!instances.includes(instance)) {
      instances.push(instance);
    }
  }
  return Array.from(byEvent.entries())
    .map(([event, instances]) => {
      const shown = instances.filter(Boolean);
      if (shown.length === 0) {
        return event;
      }
      return `${event}(${shown.join(',')})`;
    })
    .join(',');
}

function formatSummaryLine(screen) {
  const parsed = screen.parsed;
  const componentCount = countComponents(parsed.formObject.Properties);
  const blocks = screen.blocks || readTopLevelBlocks(screen.bkyPath);
  const entries = blocks.missing ? [] : blocks.entries;
  const events = groupEvents(entries, screen.name);
  const procedures = entries
    .filter((entry) => entry.kind === 'procedure')
    .map((entry) => entry.name)
    .join(',');
  return `${screen.name}: components=${componentCount} events=${events} procedures=${procedures}`;
}

function buildInspectJson(projectInfo, screens, options) {
  const payload = {
    project: projectInfo
      ? {
          name: projectInfo.name,
          main: projectInfo.main,
          propertiesPath: projectInfo.propertiesPath,
          extensions: projectInfo.extensions,
        }
      : null,
    screens: screens.map((screen) => {
      const parsed = screen.parsed;
      const componentCount = countComponents(parsed.formObject.Properties);
      const blocks = screen.blocks || readTopLevelBlocks(screen.bkyPath);
      const entries = blocks.missing ? [] : blocks.entries;
      if (options.summary) {
        return {
          name: screen.name,
          packageName: screen.packageName,
          componentCount,
          events: entries
            .filter((entry) => entry.kind === 'event')
            .map((entry) => entry.name),
          procedures: entries
            .filter((entry) => entry.kind === 'procedure')
            .map((entry) => entry.name),
        };
      }
      return {
        name: screen.name,
        packageName: screen.packageName,
        componentCount,
        components: componentNode(parsed.formObject.Properties, 0, options),
        blocks: {
          missing: blocks.missing,
          topLevelCount: entries.length,
          events: entries
            .filter((entry) => entry.kind === 'event')
            .map((entry) => entry.name),
          procedures: entries
            .filter((entry) => entry.kind === 'procedure')
            .map((entry) => entry.name),
          globals: entries
            .filter((entry) => entry.kind === 'global')
            .map((entry) => entry.name),
          other: entries
            .filter((entry) => entry.kind === 'block')
            .map((entry) => entry.summary),
        },
      };
    }),
  };
  return payload;
}

/**
 * Build a compact, read-only hierarchy/summary of a project directory or one
 * .scm screen. Never writes files.
 */
function inspectTarget(target, options = {}) {
  if (!target) {
    throw new Error('tree requires a project directory or .scm file');
  }
  const requested = path.resolve(target);
  let stat;
  try {
    stat = fs.statSync(requested);
  } catch (_) {
    throw new Error(`Target not found: ${target}`);
  }
  // Explicit targets are followed through symlinks for read-only inspection;
  // symlinked entries discovered while scanning a project tree are rejected.
  const absolute = fs.realpathSync(requested);
  stat = fs.statSync(absolute);

  const lines = [];
  let screens = [];
  let projectInfo = null;
  if (stat.isDirectory()) {
    const project = resolveProject(absolute);
    const projectName = project.properties.name || path.basename(project.projectRoot);
    const main = project.main || project.properties.main || '';
    lines.push(`Project: ${projectName} (${main})`);
    const propertiesRel = path.relative(project.projectRoot, project.propertiesPath);
    lines.push(`  properties: ${propertiesRel.split(path.sep).join('/')}`);
    const extensionsInfo = loadExternalComponents(project.projectRoot);
    if (extensionsInfo.components.length > 0) {
      lines.push(
        `  extensions: ${extensionsInfo.components
          .map((component) => `${component.name} (${component.type})`)
          .join(', ')}`
      );
    }
    const scmFiles = collectScmFiles(project.sourceDir, project.projectRoot);
    screens = scmFiles.map((scmPath) => {
      const name = path.basename(scmPath, path.extname(scmPath));
      const bkyPath = scmPath.replace(/\.scm$/i, '.bky');
      const bkyStat = safeStat(bkyPath);
      if (bkyStat && bkyStat.isSymbolicLink()) {
        const rel = path.relative(project.projectRoot, bkyPath).split(path.sep).join('/');
        throw new Error(`${rel}: symlinks are not allowed`);
      }
      return {
        name,
        scmPath,
        bkyPath,
        packageName: `${project.packagePrefix}.${name}`,
      };
    });
    if (options.screen) {
      screens = screens.filter((screen) => screen.name === options.screen);
      if (screens.length === 0) {
        throw new Error(`Screen ${options.screen} not found in ${target}`);
      }
    }
    projectInfo = {
      name: projectName,
      main,
      propertiesPath: propertiesRel.split(path.sep).join('/'),
      extensions: extensionsInfo.components.map(
        (component) => `${component.name} (${component.type})`
      ),
    };
    lines.push(`  screens: ${screens.length}`);
    if (screens.length === 0) {
      lines.push('  (no .scm screens found)');
    }
    lines.push('');
  } else if (stat.isFile() && /\.scm$/i.test(absolute)) {
    const name = path.basename(absolute, path.extname(absolute));
    if (options.screen && options.screen !== name) {
      throw new Error(`Screen ${options.screen} not found in ${target}`);
    }
    const propertiesPath = findPropertiesUpward(path.dirname(absolute));
    screens = [
      {
        name,
        scmPath: absolute,
        bkyPath: absolute.replace(/\.scm$/i, '.bky'),
        packageName: packageForScreen(propertiesPath, name),
      },
    ];
  } else if (stat.isFile() && /\.ai2$/i.test(absolute)) {
    const { compileTargetInMemory } = require('./dsl');
    const compiled = compileTargetInMemory(absolute).screens[0];
    const name = compiled.screenName;
    if (options.screen && options.screen !== name) {
      throw new Error(`Screen ${options.screen} not found in ${target}`);
    }
    const propertiesPath = findPropertiesUpward(path.dirname(absolute));
    screens = [
      {
        name,
        scmPath: compiled.scmPath,
        bkyPath: compiled.bkyPath,
        packageName: packageForScreen(propertiesPath, name),
        compiled,
      },
    ];
  } else {
    throw new Error(`Expected a project directory, .scm, or .ai2 file: ${target}`);
  }

  for (const screen of screens) {
    screen.parsed = parseScm(
      screen.compiled ? screen.compiled.scm : fs.readFileSync(screen.scmPath, 'utf8')
    );
    screen.blocks = screen.compiled
      ? readTopLevelBlocks(null, screen.compiled.bky)
      : readTopLevelBlocks(screen.bkyPath);
  }

  const formatOptions = {
    maxDepth: Number.isInteger(options.depth) ? options.depth : null,
    showProps: options.noProps !== true,
  };

  if (options.json) {
    return (
      JSON.stringify(
        buildInspectJson(projectInfo, screens, {
          ...formatOptions,
          summary: Boolean(options.summary),
        }),
        null,
        2
      ) + '\n'
    );
  }
  if (options.summary) {
    return screens.map(formatSummaryLine).join('\n') + '\n';
  }

  const sections = screens
    .map((screen) => formatScreenSection(screen, formatOptions).join('\n'));
  lines.push(sections.join('\n\n'));
  return lines.join('\n').replace(/\n+$/, '') + '\n';
}

function runSpawn(command, args, options) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: options.timeout || 10000,
    env: options.env || process.env,
  });
  if (result.error) {
    return {
      ok: false,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      error: result.error,
    };
  }
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function readIntConstant(source, name) {
  const match = source.match(
    new RegExp(`public\\s+static\\s+final\\s+int\\s+${name}\\s*=\\s*(\\d+)\\s*;`)
  );
  return match ? match[1] : null;
}

function checkVendorIntegrity() {
  const lines = [];
  const checks = { blockly: false, simpleComponents: false, buildInfo: false, yaVersion: false };

  const scriptFiles = getScriptOrder();
  const missingScripts = scriptFiles.filter((file) => {
    try {
      const stat = fs.statSync(file);
      return !stat.isFile() || stat.size === 0;
    } catch (_) {
      return true;
    }
  });
  if (missingScripts.length === 0) {
    checks.blockly = true;
    lines.push(
      `[READY] vendored Blockly: ${BLOCKLY_VERSION} runtime files present (${scriptFiles.length} files)`
    );
  } else {
    lines.push(
      `[MISSING] vendored Blockly: missing/empty ${missingScripts
        .map((file) => path.relative(VENDOR_DIR, file))
        .join(', ')}`
    );
  }

  let formVersion = null;
  let formType = null;
  try {
    const components = JSON.parse(
      fs.readFileSync(path.join(VENDOR_DIR, 'simple_components.json'), 'utf8')
    );
    const form = Array.isArray(components)
      ? components.find((component) => component && component.name === 'Form')
      : null;
    if (!Array.isArray(components) || !form || form.version === undefined) {
      throw new Error('missing Form descriptor/version');
    }
    formVersion = String(form.version);
    formType = form.type || null;
    checks.simpleComponents = true;
    lines.push(
      `[READY] simple_components.json: ${components.length} components (Form $Version ${formVersion})`
    );
  } catch (err) {
    lines.push(`[MISSING] simple_components.json: ${err.message}`);
  }

  try {
    const buildInfo = JSON.parse(
      fs.readFileSync(path.join(VENDOR_DIR, 'simple_components_build_info.json'), 'utf8')
    );
    const formEntry = Array.isArray(buildInfo)
      ? buildInfo.find(
          (entry) =>
            entry &&
            (entry.type === formType ||
              (typeof entry.type === 'string' && entry.type.endsWith('.Form')))
        )
      : null;
    if (!Array.isArray(buildInfo) || !formEntry) {
      throw new Error('missing Form entry');
    }
    checks.buildInfo = true;
    lines.push(
      `[READY] simple_components_build_info.json: ${buildInfo.length} entries (Form present)`
    );
  } catch (err) {
    lines.push(`[MISSING] simple_components_build_info.json: ${err.message}`);
  }

  try {
    const source = fs.readFileSync(
      path.join(VENDOR_DIR, 'src', 'components', 'common', 'YaVersion.java'),
      'utf8'
    );
    const yaVersion = readIntConstant(source, 'YOUNG_ANDROID_VERSION');
    const formComponentVersion = readIntConstant(source, 'FORM_COMPONENT_VERSION');
    if (!yaVersion || !formComponentVersion) {
      throw new Error('missing YOUNG_ANDROID_VERSION or FORM_COMPONENT_VERSION');
    }
    if (formVersion && formComponentVersion !== formVersion) {
      throw new Error(
        `FORM_COMPONENT_VERSION ${formComponentVersion} does not match simple_components.json Form $Version ${formVersion}`
      );
    }
    checks.yaVersion = true;
    lines.push(
      `[READY] YaVersion metadata: YaVersion ${yaVersion}, Form $Version ${formComponentVersion}`
    );
  } catch (err) {
    lines.push(`[MISSING] YaVersion metadata: ${err.message}`);
  }

  return { lines, checks };
}

function checkAdb(options, lines) {
  const env = options.env || process.env;
  const adbPath = options.adbPath || env.AI2CLI_ADB || 'adb';
  const version = runSpawn(adbPath, ['version'], { env });
  if (!version.ok) {
    const detail = version.error
      ? version.error.message
      : firstLine(version.stderr || version.stdout) || 'failed';
    lines.push(
      `[MISSING] adb: ${adbPath} unavailable (${detail}); optional for preview --usb/device checks`
    );
    return;
  }
  lines.push(`[READY] adb: ${firstLine(version.stdout || version.stderr)} (${adbPath})`);

  const devicesResult = runSpawn(adbPath, ['devices'], { env });
  if (!devicesResult.ok) {
    const detail = devicesResult.error
      ? devicesResult.error.message
      : firstLine(devicesResult.stderr || devicesResult.stdout) || 'failed';
    lines.push(`[MISSING] adb devices: ${detail}`);
    return;
  }
  const devices = [];
  const deviceLines = devicesResult.stdout.split(/\r?\n/);
  for (const raw of deviceLines) {
    const trimmed = raw.trim();
    if (!trimmed || /^List of devices attached/i.test(trimmed) || trimmed.startsWith('*')) {
      continue;
    }
    const [serial, state] = trimmed.split(/\s+/);
    if (serial && state) {
      devices.push({ serial, state });
    }
  }
  if (devices.length === 0) {
    lines.push('[READY] adb devices: none connected');
    return;
  }
  lines.push(
    `[READY] adb devices: ${devices.length} listed (${devices
      .map((device) => `${device.serial}:${device.state}`)
      .join(', ')})`
  );
  const connected = devices.filter((device) => device.state === 'device');
  for (const device of connected) {
    const packageResult = runSpawn(
      adbPath,
      ['-s', device.serial, 'shell', 'dumpsys', 'package', COMPANION_PACKAGE],
      { env }
    );
    if (!packageResult.ok) {
      const detail = packageResult.error
        ? packageResult.error.message
        : firstLine(packageResult.stderr || packageResult.stdout) || 'failed';
      lines.push(
        `[MISSING] MIT AI2 Companion: unavailable on ${device.serial} (${detail})`
      );
      continue;
    }
    const versionMatch = packageResult.stdout.match(/versionName=([^\s]+)/);
    if (versionMatch) {
      lines.push(
        `[READY] MIT AI2 Companion: ${versionMatch[1]} on ${device.serial}`
      );
    } else {
      lines.push(
        `[MISSING] MIT AI2 Companion: not installed on ${device.serial} (${COMPANION_PACKAGE})`
      );
    }
  }
}

function checkBuildToolchain(options, lines) {
  const env = options.env || process.env;
  const javaInfo = detectJava({ env, javaPath: options.javaPath });
  const javaPath = javaInfo.path;
  let toolEnv = env;
  if (path.isAbsolute(javaPath)) {
    let resolved = javaPath;
    try {
      resolved = fs.realpathSync(javaPath);
    } catch (_) {
      resolved = javaPath;
    }
    const binDir = path.dirname(resolved);
    toolEnv = {
      ...env,
      JAVA_HOME: path.dirname(binDir),
      PATH: `${binDir}${path.delimiter}${env.PATH || ''}`,
    };
  }
  const java = runSpawn(javaPath, ['-version'], { env: toolEnv });
  if (java.ok) {
    lines.push(
      `[READY] JDK: ${firstLine(java.stderr || java.stdout)} (${javaPath}${
        javaInfo.source === 'auto' ? ', auto-detected' : ''
      })`
    );
  } else {
    const detail = java.error
      ? java.error.message
      : firstLine(java.stderr || java.stdout) || 'failed';
    lines.push(
      `[MISSING] JDK: ${javaPath} unavailable (${detail}); required for release builds. ` +
        'No JDK? Use "ai2cli export" plus a hosted/CI build (see README "Release builds")'
    );
  }

  const antInfo = detectAnt({ env, antPath: options.antPath });
  const antPath = antInfo.path;
  const ant = runSpawn(antPath, ['-version'], { env: toolEnv });
  if (ant.ok) {
    lines.push(
      `[READY] Ant: ${firstLine(ant.stdout || ant.stderr)} (${antPath}${
        antInfo.source === 'auto' ? ', auto-detected' : ''
      })`
    );
  } else {
    const detail = ant.error
      ? ant.error.message
      : firstLine(ant.stderr || ant.stdout) || 'failed';
    lines.push(
      `[MISSING] Ant: ${antPath} unavailable (${detail}); required only for source provisioning, not for installed toolchains`
    );
  }

  try {
    const toolchain = resolveToolchain({
      toolchainDir: options.toolchainDir,
      cacheRoot: options.cacheRoot,
      env,
    });
    const sdkNote = toolchain.sdkClasspathDir
      ? `; SDK payload: ${toolchain.sdkClasspathDir}`
      : toolchain.legacy
        ? '; legacy embedded SDK'
        : '';
    lines.push(
      `[READY] buildserver toolchain: ${toolchain.dir} (variant ${toolchain.variant}, ` +
        `source ${toolchain.source}, capabilities ${toolchain.capabilities.join('+')}${sdkNote})`
    );
  } catch (err) {
    const cacheRoot = resolveCacheRoot({ cacheRoot: options.cacheRoot, env });
    lines.push(
      `[MISSING] buildserver toolchain: ${err.message
        .split('\n')
        .filter(Boolean)
        .join(' ')} (cache ${cacheRoot}, platform ${platformIdFor()})`
    );
  }
}

/**
 * Read-only environment diagnostic. Core Node/vendor checks determine `ok`;
 * optional adb/JDK/Ant/buildserver issues are reported but do not fail it.
 */
function runDoctor(options = {}) {
  const lines = ['ai2cli doctor'];
  const nodeVersion = options.nodeVersion || process.version;
  const nodeMajor = Number(String(nodeVersion).replace(/^v/, '').split('.')[0]);
  const nodeOk = Number.isInteger(nodeMajor) && nodeMajor >= 18;
  lines.push(
    `[${nodeOk ? 'READY' : 'MISSING'}] Node.js: ${nodeVersion}` +
      (nodeOk ? '' : ' (requires Node.js 18+)')
  );

  const vendor = checkVendorIntegrity();
  lines.push(...vendor.lines);
  const coreOk = nodeOk && Object.values(vendor.checks).every(Boolean);

  const optionalStart = lines.length;
  checkAdb(options, lines);
  checkBuildToolchain(options, lines);
  const optionalMissing = [];
  for (const line of lines.slice(optionalStart)) {
    if (!line.startsWith('[MISSING] ')) {
      continue;
    }
    const label = line.slice('[MISSING] '.length).split(':')[0].trim();
    if (label && !optionalMissing.includes(label)) {
      optionalMissing.push(label);
    }
  }
  const optionalNote =
    optionalMissing.length > 0
      ? `; optional tools missing: ${optionalMissing.join(', ')}`
      : '; optional tools ready';
  lines.push(
    coreOk
      ? `Result: OK (core Node/vendor checks passed${optionalNote})`
      : `Result: FAILED (core Node/vendor checks failed${optionalNote})`
  );
  return {
    ok: coreOk,
    lines,
    checks: { node: nodeOk, ...vendor.checks },
  };
}

module.exports = {
  inspectTarget,
  readTopLevelBlocks,
  summarizeBlock,
  runDoctor,
};
