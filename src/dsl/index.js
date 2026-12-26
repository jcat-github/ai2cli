'use strict';

// Public DSL entry points: module loading, merging, and compile orchestration.

const fs = require('fs');
const path = require('path');

const {
  DslError,
  fail,
  makeDisplayPath,
  stampFileLabels,
  SCREEN_RE,
  DSL_KEYWORDS,
} = require('./shared');
const { tokenize } = require('./lexer');
const { parseModuleSource } = require('./parser');
const { BUILTIN_NAMES } = require('./builtins');
const { loadComponentRegistry } = require('./registry');
const { emitScreenUi, renderScm } = require('./scm-emitter');
const { emitBlocks, renderBkyXml } = require('./bky-emitter');
const { validateScreenName } = require('../scaffold');
const { findProjectRootForScm } = require('../extensions');
const {
  getMainScreenName,
  getScreenTheme,
  projectConfigUpdates,
  readProjectProperties,
  syncProjectConfig,
} = require('../project-config');

const RESERVED_NAMES = new Set([...DSL_KEYWORDS, ...BUILTIN_NAMES]);

function checkReservedDeclName(name, kind, label, line, col) {
  if (RESERVED_NAMES.has(name)) {
    fail(
      label,
      line,
      col,
      `${kind} name "${name}" is reserved (it conflicts with a builtin function or DSL keyword)`
    );
  }
}

function checkReservedComponentNames(components, fallbackLabel) {
  for (const node of components || []) {
    if (node && node.type !== '__spacer__') {
      const nameProp = (node.props || []).find((p) => p.key === 'Name');
      if (
        nameProp &&
        nameProp.value &&
        nameProp.value.kind === 'string' &&
        RESERVED_NAMES.has(nameProp.value.value)
      ) {
        checkReservedDeclName(
          nameProp.value.value,
          'Component',
          node.fileLabel || fallbackLabel,
          nameProp.line,
          nameProp.col
        );
      }
      checkReservedComponentNames(node.children, fallbackLabel);
    }
  }
}

function screenFileCandidates(dir, screenName) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return [];
  }
  const mainName = `${screenName}.ai2`;
  const prefix = `${screenName}.`;
  const results = [];
  for (const entry of entries) {
    if (!entry.name.endsWith('.ai2')) {
      continue;
    }
    if (entry.name !== mainName && !(entry.name.startsWith(prefix) && entry.name.length > prefix.length + 4)) {
      continue;
    }
    if (!entry.isFile() && !entry.isSymbolicLink()) {
      continue;
    }
    const file = path.join(dir, entry.name);
    try {
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        continue;
      }
    } catch (_) {
      continue;
    }
    results.push(file);
  }
  results.sort((a, b) => {
    const aMain = path.basename(a) === mainName;
    const bMain = path.basename(b) === mainName;
    if (aMain && !bMain) return -1;
    if (!aMain && bMain) return 1;
    return path.basename(a) < path.basename(b) ? -1 : path.basename(a) > path.basename(b) ? 1 : 0;
  });
  return results;
}

function compileScreen(options) {
  const {
    screenName,
    files,
    entryFile,
    registry,
    displayPath,
    parseCache,
    projectRoot,
  } = options;
  const label = displayPath(entryFile || files[0] || screenName);

  const modules = [];
  const visited = new Set();
  const stack = [];

  function parseCached(abs) {
    if (parseCache && parseCache.has(abs)) {
      return parseCache.get(abs);
    }
    let source;
    try {
      const stat = fs.lstatSync(abs);
      if (stat.isSymbolicLink()) {
        throw new DslError(`${displayPath(abs)}: symlinked .ai2 files are not allowed`);
      }
      if (!stat.isFile()) {
        throw new DslError(`${displayPath(abs)}: not a regular file`);
      }
      source = fs.readFileSync(abs, 'utf8');
    } catch (err) {
      if (err instanceof DslError) {
        throw err;
      }
      throw new DslError(`${displayPath(abs)}: cannot read .ai2 file (${err.message})`);
    }
    const ast = parseModuleSource(source, displayPath(abs));
    if (parseCache) {
      parseCache.set(abs, ast);
    }
    return ast;
  }

  function loadModule(file, fromLoc) {
    const abs = path.resolve(file);
    if (stack.includes(abs)) {
      const cycle = [...stack.slice(stack.indexOf(abs)), abs]
        .map((item) => displayPath(item))
        .join(' -> ');
      const loc = fromLoc
        ? `${displayPath(fromLoc.file)}:${fromLoc.line}:${fromLoc.col}: `
        : '';
      throw new DslError(`${loc}Circular import detected: ${cycle}`);
    }
    if (visited.has(abs)) {
      return;
    }
    let ast;
    try {
      ast = parseCached(abs);
    } catch (err) {
      if (err instanceof DslError) {
        throw err;
      }
      throw new DslError(err && err.message ? err.message : String(err));
    }
    visited.add(abs);
    stack.push(abs);
    const module = { file: abs, label: displayPath(abs), ast };
    modules.push(module);
    for (const imp of ast.imports || []) {
      const resolved = path.resolve(path.dirname(abs), imp.path);
      let exists = false;
      try {
        exists = fs.existsSync(resolved);
      } catch (_) {
        exists = false;
      }
      if (!exists) {
        fail(displayPath(abs), imp.line, imp.col, `Imported file not found: ${JSON.stringify(imp.path)}`);
      }
      loadModule(resolved, { file: abs, line: imp.line, col: imp.col });
    }
    stack.pop();
  }

  const orderedFiles = [];
  const addFile = (file) => {
    const abs = path.resolve(file);
    if (!orderedFiles.includes(abs)) {
      orderedFiles.push(abs);
    }
  };
  if (entryFile) {
    addFile(entryFile);
  }
  for (const file of files || []) {
    addFile(file);
  }
  if (orderedFiles.length === 0) {
    throw new DslError(`No .ai2 files found for screen ${screenName}`);
  }
  for (const file of orderedFiles) {
    loadModule(file, null);
  }

  const screenDecls = [];
  const declOrder = [];
  const seenGlobals = new Map();
  const seenProcs = new Map();
  const seenEvents = new Map();

  for (const module of modules) {
    const ast = module.ast;
    if (ast.screen) {
      stampFileLabels(ast.screen, module.file, module.label);
      screenDecls.push({ decl: ast.screen, module });
    }
    for (const decl of ast.decls || []) {
      stampFileLabels(decl, module.file, module.label);
      const item = { ...decl, file: module.file, fileLabel: module.label };
      if (decl.kind === 'global') {
        checkReservedDeclName(decl.name, 'Global variable', module.label, decl.line, decl.col);
        if (seenGlobals.has(decl.name)) {
          const first = seenGlobals.get(decl.name);
          fail(
            module.label,
            decl.line,
            decl.col,
            `Duplicate global "${decl.name}" (first defined at ${first.fileLabel}:${first.line})`
          );
        }
        seenGlobals.set(decl.name, item);
      } else if (decl.kind === 'proc') {
        checkReservedDeclName(decl.name, 'Procedure', module.label, decl.line, decl.col);
        if (seenProcs.has(decl.name)) {
          const first = seenProcs.get(decl.name);
          fail(
            module.label,
            decl.line,
            decl.col,
            `Duplicate procedure "${decl.name}" (first defined at ${first.fileLabel}:${first.line})`
          );
        }
        seenProcs.set(decl.name, item);
      } else if (decl.kind === 'event') {
        const key = decl.generic
          ? `any ${decl.componentType}.${decl.event}`
          : `${decl.component}.${decl.event}`;
        if (seenEvents.has(key)) {
          const first = seenEvents.get(key);
          fail(
            module.label,
            decl.line,
            decl.col,
            `Duplicate event handler for "${key}" (first defined at ${first.fileLabel}:${first.line})`
          );
        }
        seenEvents.set(key, item);
      }
      declOrder.push(item);
    }
  }

  if (screenDecls.length === 0) {
    throw new DslError(
      `${label}: no screen declaration found for screen "${screenName}" (expected "screen ${screenName}(...) { ... }")`
    );
  }
  if (screenDecls.length > 1) {
    const second = screenDecls[1];
    const first = screenDecls[0];
    throw new DslError(
      `${second.module.label}:${second.decl.line}:${second.decl.col}: ` +
        `Duplicate screen declaration for "${second.decl.name}" ` +
        `(first declared at ${first.module.label}:${first.decl.line}:${first.decl.col})`
    );
  }
  const screenEntry = screenDecls[0];
  if (screenEntry.decl.name !== screenName) {
    throw new DslError(
      `${screenEntry.module.label}:${screenEntry.decl.line}:${screenEntry.decl.col}: ` +
        `Screen declaration "${screenEntry.decl.name}" does not match screen/file name "${screenName}"`
    );
  }

  checkReservedComponentNames(screenEntry.decl.components, screenEntry.module.label);

  const merged = {
    modules,
    screen: screenEntry.decl,
    declOrder,
  };
  const uiInfo = emitScreenUi(merged.screen, {
    registry,
    screenName,
    label: screenEntry.module.label,
  });
  const bky = emitBlocks(merged, uiInfo, registry, {
    label: screenEntry.module.label,
    labelFor: displayPath,
  });
  const scm = renderScm(uiInfo.formObject);

  return {
    screenName,
    modules: modules.map((m) => m.file),
    scm,
    bky,
    formObject: uiInfo.formObject,
  };
}

function listAi2Files(dir) {
  const results = [];
  function walk(current) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_) {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'build' || entry.name === 'node_modules' || entry.name === '.git') {
          continue;
        }
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.ai2')) {
        results.push(full);
      }
    }
  }
  walk(path.resolve(dir));
  return results;
}

function discoverProjectScreens(projectDir, sourceDir, displayPath, parseCache) {
  const allFiles = listAi2Files(sourceDir);
  if (allFiles.length === 0) {
    throw new DslError(`No .ai2 files found under ${displayPath(sourceDir)}`);
  }
  const parsed = new Map();
  for (const file of allFiles) {
    let source;
    try {
      source = fs.readFileSync(file, 'utf8');
    } catch (err) {
      throw new DslError(`${displayPath(file)}: cannot read .ai2 file (${err.message})`);
    }
    const ast = parseModuleSource(source, displayPath(file));
    parsed.set(path.resolve(file), ast);
    if (parseCache) {
      parseCache.set(path.resolve(file), ast);
    }
  }
  const imported = new Set();
  for (const [file, ast] of parsed) {
    for (const imp of ast.imports || []) {
      imported.add(path.resolve(path.dirname(file), imp.path));
    }
  }
  const groups = new Map();
  for (const file of allFiles) {
    const abs = path.resolve(file);
    if (imported.has(abs)) {
      continue;
    }
    const stem = path.basename(abs).slice(0, -4);
    const screenName = stem.split('.')[0];
    if (!SCREEN_RE.test(screenName)) {
      throw new DslError(
        `${displayPath(abs)}: cannot derive a screen name from filename (expected "<ScreenName>.ai2" or "<ScreenName>.<module>.ai2")`
      );
    }
    const key = `${path.dirname(abs)}\u0000${screenName}`;
    if (!groups.has(key)) {
      groups.set(key, {
        screenName,
        dir: path.dirname(abs),
        files: screenFileCandidates(path.dirname(abs), screenName),
      });
    }
  }
  return [...groups.values()];
}

function resolveCompileTarget(targetArg) {
  if (!targetArg) {
    throw new DslError('compile requires a project directory or .ai2 file');
  }
  const abs = path.resolve(targetArg);
  let stat;
  try {
    stat = fs.lstatSync(abs);
  } catch (_) {
    throw new DslError(`Target not found: ${targetArg}`);
  }
  if (stat.isSymbolicLink()) {
    throw new DslError(`Target must not be a symlink: ${targetArg}`);
  }
  if (stat.isDirectory()) {
    return { kind: 'project', dir: abs };
  }
  if (stat.isFile() && /\.ai2$/i.test(abs)) {
    return { kind: 'file', file: abs };
  }
  throw new DslError(`compile expects a project directory or .ai2 file: ${targetArg}`);
}

/**
 * Compile .ai2 sources into memory without writing .scm/.bky files or
 * touching project configuration. Used by read-only CLI commands so a direct
 * .ai2 target never mutates the project.
 */
function compileTargetInMemory(targetArg, options = {}) {
  const resolved = resolveCompileTarget(targetArg);
  const parseCache = new Map();
  const screens = [];
  let projectRoot = null;
  let projectDir = null;
  let sourceDir = null;
  let mainScreenName = null;

  if (resolved.kind === 'project') {
    const { resolveProject } = require('../scaffold');
    const project = resolveProject(resolved.dir);
    projectRoot = project.projectRoot;
    projectDir = project.projectRoot;
    sourceDir = project.sourceDir;
    mainScreenName = project.mainScreenName;
    const displayPath = makeDisplayPath(projectRoot);
    const groups = discoverProjectScreens(projectDir, sourceDir, displayPath, parseCache);
    for (const group of groups) {
      if (group.files.length === 0) {
        continue;
      }
      const entry =
        group.files.find((file) => path.basename(file) === `${group.screenName}.ai2`) ||
        group.files[0];
      const registry = loadComponentRegistry(projectRoot, { yaVersion: options.yaVersion });
      const compiled = compileScreen({
        screenName: group.screenName,
        files: group.files,
        entryFile: entry,
        registry,
        displayPath,
        parseCache,
        projectRoot,
      });
      screens.push({
        ...compiled,
        dir: group.dir,
        scmPath: path.join(group.dir, `${group.screenName}.scm`),
        bkyPath: path.join(group.dir, `${group.screenName}.bky`),
      });
    }
  } else {
    const file = resolved.file;
    const dir = path.dirname(file);
    const stem = path.basename(file).slice(0, -4);
    const screenName = stem.split('.')[0];
    validateScreenName(screenName);
    projectRoot = findProjectRootForScm(file);
    if (projectRoot) {
      const projectInfo = readProjectProperties(projectRoot);
      mainScreenName = projectInfo.mainScreenName || getMainScreenName(projectInfo.properties);
    }
    const displayPath = makeDisplayPath(projectRoot || dir);
    const candidates = screenFileCandidates(dir, screenName);
    const files = candidates.length > 0 ? candidates : [file];
    if (!files.some((candidate) => path.resolve(candidate) === path.resolve(file))) {
      files.unshift(file);
    }
    const entry =
      files.find((candidate) => path.basename(candidate) === `${screenName}.ai2`) ||
      (path.resolve(file) && files.includes(path.resolve(file))
        ? path.resolve(file)
        : files[0]);
    const registry = loadComponentRegistry(projectRoot, { yaVersion: options.yaVersion });
    const compiled = compileScreen({
      screenName,
      files,
      entryFile: entry,
      registry,
      displayPath,
      parseCache,
      projectRoot,
    });
    screens.push({
      ...compiled,
      dir,
      scmPath: path.join(dir, `${screenName}.scm`),
      bkyPath: path.join(dir, `${screenName}.bky`),
    });
  }

  if (screens.length === 0) {
    throw new DslError(`No screens found to compile from ${targetArg}`);
  }

  let explicitTheme = null;
  let explicitThemeScreen = null;
  for (const output of screens) {
    const theme = getScreenTheme(output.formObject.Properties);
    if (!theme) {
      continue;
    }
    if (explicitTheme && explicitTheme !== theme) {
      throw new DslError(
        `Conflicting screen Theme values: ${explicitThemeScreen} uses "${explicitTheme}" ` +
          `but ${output.screenName} uses "${theme}". All screens in a project must use the same Theme.`
      );
    }
    explicitTheme = theme;
    explicitThemeScreen = output.screenName;
  }

  return {
    ok: true,
    target: targetArg,
    kind: resolved.kind,
    projectRoot,
    projectDir,
    sourceDir,
    mainScreenName,
    screens: screens.map((output) => ({
      screenName: output.screenName,
      dir: output.dir,
      scmPath: output.scmPath,
      bkyPath: output.bkyPath,
      modules: output.modules,
      scm: output.scm,
      bky: output.bky,
      formObject: output.formObject,
    })),
  };
}

/**
 * Compile one or more .ai2 screens into canonical .scm + .bky files, then run
 * validate and lint on the produced output.
 */
async function compileTarget(targetArg, options = {}) {
  // Lazy require to keep parser/unit usage light and avoid load cycles.
  const { validateProject } = require('../validate');
  const { lintTarget } = require('../lint');

  const resolved = resolveCompileTarget(targetArg);
  const parseCache = new Map();
  const outputs = [];
  let projectRoot = null;
  let projectDir = null;
  let mainScreenName = null;
  let validationTarget = null;
  let displayPath;
  let effectivePackageName = options.packageName;

  if (resolved.kind === 'project') {
    const { resolveProject } = require('../scaffold');
    const project = resolveProject(resolved.dir);
    projectRoot = project.projectRoot;
    projectDir = project.projectRoot;
    mainScreenName = project.mainScreenName;
    displayPath = makeDisplayPath(projectRoot);
    const groups = discoverProjectScreens(projectDir, project.sourceDir, displayPath, parseCache);
    for (const group of groups) {
      if (group.files.length === 0) {
        continue;
      }
      const entry = group.files.find(
        (file) => path.basename(file) === `${group.screenName}.ai2`
      ) || group.files[0];
      const registry = loadComponentRegistry(projectRoot, { yaVersion: options.yaVersion });
      const compiled = compileScreen({
        screenName: group.screenName,
        files: group.files,
        entryFile: entry,
        registry,
        displayPath,
        parseCache,
        projectRoot,
      });
      outputs.push({
        ...compiled,
        dir: group.dir,
        scmPath: path.join(group.dir, `${group.screenName}.scm`),
        bkyPath: path.join(group.dir, `${group.screenName}.bky`),
      });
    }
    validationTarget = projectDir;
  } else {
    const file = resolved.file;
    const dir = path.dirname(file);
    const stem = path.basename(file).slice(0, -4);
    const screenName = stem.split('.')[0];
    validateScreenName(screenName);
    projectRoot = findProjectRootForScm(file);
    if (projectRoot) {
      const projectInfo = readProjectProperties(projectRoot);
      mainScreenName = projectInfo.mainScreenName || getMainScreenName(projectInfo.properties);
    }
    displayPath = makeDisplayPath(projectRoot || dir);
    const candidates = screenFileCandidates(dir, screenName);
    const files = candidates.length > 0 ? candidates : [file];
    if (!files.some((f) => path.resolve(f) === path.resolve(file))) {
      files.unshift(file);
    }
    const entry = files.find(
      (f) => path.basename(f) === `${screenName}.ai2`
    ) || (path.resolve(file) && files.includes(path.resolve(file)) ? path.resolve(file) : files[0]);
    const registry = loadComponentRegistry(projectRoot, { yaVersion: options.yaVersion });
    const compiled = compileScreen({
      screenName,
      files,
      entryFile: entry,
      registry,
      displayPath,
      parseCache,
      projectRoot,
    });
    const scmPath = path.join(dir, `${screenName}.scm`);
    const bkyPath = path.join(dir, `${screenName}.bky`);
    outputs.push({ ...compiled, dir, scmPath, bkyPath });
    validationTarget = scmPath;
    if (!effectivePackageName && !projectRoot) {
      effectivePackageName = `com.example.${screenName.toLowerCase()}.${screenName}`;
    }
  }

  if (outputs.length === 0) {
    throw new DslError(`No screens found to compile from ${targetArg}`);
  }

  let explicitTheme = null;
  let explicitThemeScreen = null;
  for (const output of outputs) {
    const theme = getScreenTheme(output.formObject.Properties);
    if (!theme) {
      continue;
    }
    if (explicitTheme && explicitTheme !== theme) {
      throw new DslError(
        `Conflicting screen Theme values: ${explicitThemeScreen} uses "${explicitTheme}" ` +
          `but ${output.screenName} uses "${theme}". All screens in a project must use the same Theme.`
      );
    }
    explicitTheme = theme;
    explicitThemeScreen = output.screenName;
  }
  const updates = {};
  const mainOutput = mainScreenName
    ? outputs.find((output) => output.screenName === mainScreenName)
    : null;
  if (mainOutput) {
    Object.assign(updates, projectConfigUpdates(mainOutput.formObject.Properties));
  }
  if (!updates.theme && explicitTheme) {
    updates.theme = explicitTheme;
  }
  if (projectRoot && Object.keys(updates).length > 0) {
    syncProjectConfig(projectRoot, updates);
  }

  for (const output of outputs) {
    fs.mkdirSync(output.dir, { recursive: true });
    fs.writeFileSync(output.scmPath, output.scm, 'utf8');
    fs.writeFileSync(output.bkyPath, output.bky, 'utf8');
  }

  const validation = await validateProject({
    target: validationTarget,
    packageName: effectivePackageName,
    runtime: options.runtime || 'auto',
    verbose: Boolean(options.verbose),
    strict: Boolean(options.strict),
  });
  const lint = lintTarget(validationTarget);
  const strict = Boolean(options.strict);
  const lintFailed = lint.errors.length > 0 || (strict && lint.warnings.length > 0);
  const ok = validation.ok && !lintFailed;

  return {
    ok,
    target: targetArg,
    projectDir,
    validationTarget,
    strict,
    screens: outputs.map((output) => ({
      screenName: output.screenName,
      scmPath: output.scmPath,
      bkyPath: output.bkyPath,
      modules: output.modules,
      formObject: output.formObject,
    })),
    validation,
    lint,
  };
}

module.exports = {
  DslError,
  tokenize,
  parseModuleSource,
  parseDsl: parseModuleSource,
  loadComponentRegistry,
  compileScreen,
  compileTargetInMemory,
  compileTarget,
  compileDsl: compileTarget,
  renderBkyXml,
  screenFileCandidates,
  listAi2Files,
};
