'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseScm } = require('./scm');
const { generateYail } = require('./generate');
const { lintScreen, formatIssue } = require('./lint');
const { readJavaProperties } = require('./properties');
const { VENDOR_DIR } = require('./upstream');
const { loadExternalComponents } = require('./extensions');
const { projectConfigErrors } = require('./project-config');

const QUALIFIED_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/;
const URL_RE = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//;

let cachedAssetProps = null;

function toPosix(value) {
  return value.split(path.sep).join('/');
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

function findPropertiesInDir(dir) {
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
  return null;
}

function findPropertiesUpward(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    const found = findPropertiesInDir(dir);
    if (found) {
      return found;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function getAssetPropertiesByType() {
  if (!cachedAssetProps) {
    const file = path.join(VENDOR_DIR, 'simple_components.json');
    const descriptors = JSON.parse(fs.readFileSync(file, 'utf8'));
    cachedAssetProps = new Map();
    for (const descriptor of descriptors) {
      if (!descriptor || typeof descriptor.name !== 'string') {
        continue;
      }
      const names = new Set();
      for (const property of descriptor.properties || []) {
        if (property && property.editorType === 'asset' && typeof property.name === 'string') {
          names.add(property.name);
        }
      }
      for (const property of descriptor.blockProperties || []) {
        if (
          property &&
          property.helper &&
          property.helper.type === 'ASSET' &&
          typeof property.name === 'string'
        ) {
          names.add(property.name);
        }
      }
      if (names.size > 0) {
        cachedAssetProps.set(descriptor.name, names);
      }
    }
  }
  return cachedAssetProps;
}

function eachComponent(component, visit) {
  if (!component || typeof component !== 'object') {
    return;
  }
  visit(component);
  if (Array.isArray(component.$Components)) {
    for (const child of component.$Components) {
      eachComponent(child, visit);
    }
  }
}

function assetPropertiesForDescriptors(extraDescriptors) {
  const propsByType = new Map(getAssetPropertiesByType());
  for (const descriptor of extraDescriptors || []) {
    if (!descriptor || typeof descriptor.name !== 'string') {
      continue;
    }
    const names = new Set();
    for (const property of descriptor.properties || []) {
      if (property && property.editorType === 'asset' && typeof property.name === 'string') {
        names.add(property.name);
      }
    }
    for (const property of descriptor.blockProperties || []) {
      if (
        property &&
        property.helper &&
        property.helper.type === 'ASSET' &&
        typeof property.name === 'string'
      ) {
        names.add(property.name);
      }
    }
    if (names.size > 0) {
      propsByType.set(descriptor.name, names);
    }
  }
  return propsByType;
}

function collectAssetReferences(parsed, screenName, extraDescriptors = []) {
  const propsByType = assetPropertiesForDescriptors(extraDescriptors);
  const references = [];
  eachComponent(parsed.formObject.Properties, (component) => {
    const assetProps = propsByType.get(component.$Type);
    if (!assetProps) {
      return;
    }
    for (const propertyName of assetProps) {
      const value = component[propertyName];
      if (typeof value !== 'string') {
        continue;
      }
      const trimmed = value.trim();
      if (!trimmed || URL_RE.test(trimmed)) {
        continue;
      }
      references.push({
        screen: screenName,
        component: component.$Name,
        type: component.$Type,
        property: propertyName,
        value: trimmed,
      });
    }
  });
  return references;
}

function analyzeProjectProperties(propertiesPath, projectRoot) {
  const errors = [];
  const warnings = [];
  const properties = readJavaProperties(propertiesPath);
  const propertiesDir = path.dirname(propertiesPath);
  const propsLabel = displayPath(projectRoot, propertiesPath);

  const main = properties.main;
  let packagePrefix = null;
  let mainScreenName = null;
  if (!main) {
    errors.push(`${propsLabel}: missing required "main" property`);
  } else if (!QUALIFIED_NAME_RE.test(main)) {
    errors.push(
      `${propsLabel}: "main" must be a qualified form name like com.example.app.Screen1 (found "${main}")`
    );
  } else {
    const lastDot = main.lastIndexOf('.');
    packagePrefix = main.slice(0, lastDot);
    mainScreenName = main.slice(lastDot + 1);
  }
  if (!properties.name) {
    errors.push(`${propsLabel}: missing required "name" property`);
  }

  const standardLayout =
    path.basename(propertiesDir) === 'youngandroidproject' &&
    path.basename(propertiesPath) === 'project.properties';
  const defaultSource = standardLayout ? '../src' : 'src';
  const defaultAssets = standardLayout ? '../assets' : 'assets';

  let sourceDir = path.resolve(propertiesDir, properties.source || defaultSource);
  let sourceSafe = false;
  if (isEscaping(projectRoot, sourceDir) || path.relative(projectRoot, sourceDir) === '') {
    errors.push(
      `${propsLabel}: "source" path escapes project root (${properties.source || defaultSource})`
    );
  } else if (!fs.existsSync(sourceDir)) {
    errors.push(`${propsLabel}: source directory not found (${displayPath(projectRoot, sourceDir)})`);
  } else {
    const sourceStat = fs.lstatSync(sourceDir);
    if (sourceStat.isSymbolicLink()) {
      errors.push(`${propsLabel}: source directory must not be a symlink`);
    } else if (!sourceStat.isDirectory()) {
      errors.push(
        `${propsLabel}: source path is not a directory (${displayPath(projectRoot, sourceDir)})`
      );
    } else {
      sourceSafe = true;
    }
  }

  let assetsDir = path.resolve(propertiesDir, properties.assets || defaultAssets);
  let assetsSafe = false;
  if (isEscaping(projectRoot, assetsDir) || path.relative(projectRoot, assetsDir) === '') {
    errors.push(
      `${propsLabel}: "assets" path escapes project root (${properties.assets || defaultAssets})`
    );
  } else {
    assetsSafe = true;
    try {
      const assetsStat = fs.lstatSync(assetsDir);
      if (assetsStat.isSymbolicLink()) {
        assetsSafe = false;
        errors.push(`${propsLabel}: assets directory must not be a symlink`);
      } else if (!assetsStat.isDirectory()) {
        assetsSafe = false;
        errors.push(
          `${propsLabel}: assets path is not a directory (${displayPath(projectRoot, assetsDir)})`
        );
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        assetsSafe = false;
        errors.push(`${propsLabel}: cannot inspect assets directory (${err.message})`);
      }
      // A missing assets directory is allowed when no assets are referenced.
    }
  }

  return {
    properties,
    propertiesPath,
    propertiesDir,
    projectRoot,
    standardLayout,
    main,
    packagePrefix,
    mainScreenName,
    sourceDir,
    sourceSafe,
    assetsDir,
    assetsSafe,
    errors,
    warnings,
  };
}

// Walk regular files under rootDir, rejecting symlinks and special files.
function walkRegularFiles(rootDir, projectRoot) {
  const files = [];
  const errors = [];

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      errors.push(`${projectRoot ? displayPath(projectRoot, dir) : dir}: cannot read directory (${err.message})`);
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const shown = projectRoot ? displayPath(projectRoot, full) : full;
      let stat;
      try {
        stat = fs.lstatSync(full);
      } catch (err) {
        errors.push(`${shown}: cannot stat entry (${err.message})`);
        continue;
      }
      if (stat.isSymbolicLink()) {
        errors.push(`${shown}: symlinks are not allowed`);
        continue;
      }
      if (stat.isDirectory()) {
        walk(full);
      } else if (stat.isFile()) {
        files.push({
          path: full,
          relativeToRoot: projectRoot ? toPosix(path.relative(projectRoot, full)) : null,
          size: stat.size,
        });
      } else {
        errors.push(`${shown}: unsupported non-regular file`);
      }
    }
  }
  walk(rootDir);
  return { files, errors };
}

function resolveProjectRoot(propertiesPath) {
  const propertiesDir = path.dirname(propertiesPath);
  if (
    path.basename(propertiesDir) === 'youngandroidproject' &&
    path.basename(propertiesPath) === 'project.properties'
  ) {
    return path.dirname(propertiesDir);
  }
  return propertiesDir;
}

/**
 * Validate a project directory or a single .scm screen.
 *
 * Dry-run YAIL generation is performed for every validated screen with no
 * outPath, so validation never writes files to disk.
 */
async function validateProject(options = {}) {
  const targetArg = options.target || options.projectDir || options.scmPath;
  if (!targetArg) {
    throw new Error('Missing validation target: provide a project directory or .scm file');
  }
  const targetInput = path.resolve(targetArg);
  if (!fs.existsSync(targetInput)) {
    throw new Error(`Target not found: ${targetArg}`);
  }
  // Explicit targets follow symlinks to their real path; symlinks discovered
  // inside a scanned project source tree are still reported as errors.
  const target = fs.realpathSync(targetInput);
  const targetStat = fs.statSync(target);
  let scope;
  let propertiesPath = null;
  let targetScmPath = null;
  let dslScreen = null;
  if (targetStat.isDirectory()) {
    scope = 'project';
    propertiesPath = findPropertiesInDir(target);
    if (!propertiesPath) {
      throw new Error(`project.properties not found in ${targetArg}`);
    }
  } else if (targetStat.isFile() && /\.scm$/i.test(target)) {
    scope = 'screen';
    targetScmPath = target;
    propertiesPath = findPropertiesUpward(path.dirname(target));
  } else if (targetStat.isFile() && /\.ai2$/i.test(target)) {
    const { compileTargetInMemory } = require('./dsl');
    const compiled = compileTargetInMemory(target);
    dslScreen = compiled.screens[0];
    scope = 'screen';
    targetScmPath = dslScreen.scmPath;
    propertiesPath = findPropertiesUpward(path.dirname(target));
  } else {
    throw new Error(`Expected a project directory, .scm, or .ai2 file: ${targetArg}`);
  }

  const errors = [];
  const warnings = [];
  const runtime = options.runtime || 'auto';
  const verbose = Boolean(options.verbose);

  let propsInfo = null;
  const projectRoot = propertiesPath
    ? resolveProjectRoot(propertiesPath)
    : scope === 'screen'
      ? path.dirname(targetScmPath)
      : target;
  if (propertiesPath) {
    propsInfo = analyzeProjectProperties(propertiesPath, projectRoot);
    errors.push(...propsInfo.errors);
    warnings.push(...propsInfo.warnings);
  }
  const extensionsInfo = loadExternalComponents(projectRoot);
  errors.push(...extensionsInfo.errors);

  let assetsDir = null;
  if (propsInfo && propsInfo.assetsSafe) {
    assetsDir = propsInfo.assetsDir;
  } else if (!propsInfo) {
    assetsDir = path.join(projectRoot, 'assets');
  }

  const screenEntries = [];
  const allScmRelatives = new Set();
  const allBkyRelatives = [];
  const ai2ScreenNames = new Set();
  let ai2CompileFailed = false;

  if (scope === 'project') {
    if (propsInfo && propsInfo.sourceSafe) {
      const walk = walkRegularFiles(propsInfo.sourceDir, projectRoot);
      errors.push(...walk.errors);
      const ai2Files = [];
      for (const file of walk.files) {
        if (/\.ai2$/i.test(file.path)) {
          ai2Files.push(file.path);
          const stem = path.basename(file.path, path.extname(file.path));
          ai2ScreenNames.add(stem.split('.')[0]);
        } else if (/\.scm$/i.test(file.path)) {
          const name = path.basename(file.path, path.extname(file.path));
          allScmRelatives.add(file.relativeToRoot);
          if (hasAi2ForScreen(path.dirname(file.path), name)) {
            // Generated sibling: .ai2 is the source when present.
            continue;
          }
          screenEntries.push({
            scmPath: file.path,
            rel: file.relativeToRoot,
            name,
          });
        } else if (/\.bky$/i.test(file.path)) {
          allBkyRelatives.push(file.relativeToRoot);
        }
      }
      if (ai2Files.length > 0) {
        const { compileTargetInMemory } = require('./dsl');
        try {
          const compiledProject = compileTargetInMemory(target);
          for (const compiled of compiledProject.screens) {
            const entryModule =
              compiled.modules.find(
                (file) => path.basename(file) === `${compiled.screenName}.ai2`
              ) ||
              compiled.modules[0] ||
              compiled.scmPath;
            allScmRelatives.add(displayPath(projectRoot, compiled.scmPath));
            screenEntries.push({
              scmPath: compiled.scmPath,
              bkyPath: compiled.bkyPath,
              rel: displayPath(projectRoot, entryModule),
              name: compiled.screenName,
              dsl: compiled,
            });
          }
        } catch (err) {
          ai2CompileFailed = true;
          errors.push(err && err.message ? err.message : String(err));
        }
      }
      if (screenEntries.length === 0 && ai2Files.length === 0) {
        errors.push(
          `No .scm or .ai2 screen files found under ${displayPath(projectRoot, propsInfo.sourceDir)}`
        );
      }
    }
    for (const bkyRel of allBkyRelatives) {
      const scmRel = bkyRel.replace(/\.bky$/i, '.scm');
      if (!allScmRelatives.has(scmRel)) {
        if (ai2CompileFailed) {
          // A failed .ai2 compile leaves the generated .scm absent; do not
          // report the matching .bky as orphaned on top of the parse error.
          const bkyAbs = path.join(projectRoot, bkyRel);
          const bkyScreenName = path.basename(bkyAbs, path.extname(bkyAbs));
          if (hasAi2ForScreen(path.dirname(bkyAbs), bkyScreenName)) {
            continue;
          }
        }
        warnings.push(`${bkyRel}: orphan .bky file without a matching .scm screen`);
      }
    }
  } else {
    const rel = dslScreen
      ? displayPath(projectRoot, target)
      : displayPath(projectRoot, targetScmPath);
    screenEntries.push({
      scmPath: targetScmPath,
      bkyPath: dslScreen ? dslScreen.bkyPath : undefined,
      rel,
      name: path.basename(targetScmPath, path.extname(targetScmPath)),
      dsl: dslScreen,
    });
    allScmRelatives.add(rel);
  }

  const screens = [];
  const assetReferences = [];
  const lintWarnings = [];

  for (const entry of screenEntries) {
    let bkyPath = entry.bkyPath || entry.scmPath.replace(/\.scm$/i, '.bky');
    let bkyRel = entry.dsl ? entry.rel : displayPath(projectRoot, bkyPath);
    if (!entry.dsl) {
      if (scope === 'screen') {
        // Explicit .scm target: follow a symlinked sibling .bky to its real path.
        try {
          const realBky = fs.realpathSync(bkyPath);
          if (realBky !== bkyPath) {
            bkyPath = realBky;
            bkyRel = displayPath(projectRoot, bkyPath);
          }
        } catch (_) {
          // Missing targets are reported below.
        }
      }
      let bkyStat = null;
      try {
        bkyStat = scope === 'screen' ? fs.statSync(bkyPath) : fs.lstatSync(bkyPath);
      } catch (_) {
        // Handled below.
      }
      if (!bkyStat) {
        errors.push(`${entry.rel}: matching blocks file not found (${bkyRel})`);
        continue;
      }
      if (scope !== 'screen' && bkyStat.isSymbolicLink()) {
        errors.push(`${bkyRel}: symlinks are not allowed`);
        continue;
      }
      if (!bkyStat.isFile()) {
        errors.push(`${bkyRel}: blocks path is not a regular file`);
        continue;
      }
    }

    let parsed;
    try {
      parsed = parseScm(
        entry.dsl ? entry.dsl.scm : fs.readFileSync(entry.scmPath, 'utf8')
      );
    } catch (err) {
      errors.push(`${entry.rel}: ${err.message}`);
      continue;
    }

    const formObject = parsed.formObject;
    if (formObject.YaVersion === undefined || formObject.YaVersion === null || String(formObject.YaVersion).trim() === '') {
      errors.push(`${entry.rel}: missing required YaVersion field`);
    }
    const formProps = formObject.Properties;
    if (formProps.$Version === undefined || formProps.$Version === null || String(formProps.$Version).trim() === '') {
      errors.push(`${entry.rel}: missing required Properties.$Version field`);
    }
    if (formProps.Uuid === undefined || formProps.Uuid === null || String(formProps.Uuid).trim() === '') {
      errors.push(`${entry.rel}: missing required Properties.Uuid field`);
    }
    if (parsed.formName !== entry.name) {
      errors.push(
        `${entry.rel}: form name "${parsed.formName}" does not match filename screen name "${entry.name}"`
      );
    }
    if (propsInfo) {
      errors.push(
        ...projectConfigErrors({
          formProperties: formProps,
          properties: propsInfo.properties,
          screenLabel: entry.rel,
          propertiesLabel: displayPath(projectRoot, propsInfo.propertiesPath),
          mainScreen: propsInfo.mainScreenName === entry.name,
        })
      );
    }

    let bkyXml;
    if (entry.dsl) {
      bkyXml = entry.dsl.bky;
    } else {
      try {
        bkyXml = fs.readFileSync(bkyPath, 'utf8');
      } catch (err) {
        errors.push(`${bkyRel}: cannot read blocks file (${err.message})`);
        continue;
      }
    }
    try {
      const issues = lintScreen({
        parsed,
        bkyXml,
        relScm: entry.rel,
        relBky: bkyRel,
        screen: entry.name,
      });
      for (const issue of issues) {
        lintWarnings.push(issue);
        warnings.push(formatIssue(issue));
      }
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      errors.push(`${bkyRel}: ${message}`);
      continue;
    }

    assetReferences.push(...collectAssetReferences(parsed, entry.name, extensionsInfo.components));

    let packageName;
    if (options.packageName) {
      packageName = options.packageName;
    } else if (propsInfo && propsInfo.packagePrefix) {
      packageName = `${propsInfo.packagePrefix}.${entry.name}`;
    }
    if (!packageName) {
      errors.push(
        `${entry.rel}: package name is required (provide project.properties main=... or --package)`
      );
      continue;
    }

    let tempDir = null;
    let generated;
    try {
      let yailScmPath = entry.scmPath;
      let yailBkyPath = bkyPath;
      if (entry.dsl) {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-validate-'));
        yailScmPath = path.join(tempDir, `${entry.name}.scm`);
        yailBkyPath = path.join(tempDir, `${entry.name}.bky`);
        fs.writeFileSync(yailScmPath, entry.dsl.scm, 'utf8');
        fs.writeFileSync(yailBkyPath, entry.dsl.bky, 'utf8');
      }
      generated = await generateYail({
        scmPath: yailScmPath,
        bkyPath: yailBkyPath,
        packageName,
        forRepl: false,
        runtime,
        verbose,
        projectRoot,
        externalComponents: extensionsInfo.components,
      });
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      errors.push(`${entry.rel}: YAIL dry-run failed: ${message}`);
      continue;
    } finally {
      if (tempDir) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
    screens.push({
      name: entry.name,
      scmPath: entry.scmPath,
      bkyPath,
      relScm: entry.rel,
      relBky: bkyRel,
      formName: parsed.formName,
      packageName,
      components: parsed.components,
      blockCount: generated.blockCount,
      topLevelBlockCount: generated.topLevelBlockCount,
      hasEvents: generated.hasEvents,
      runtime: generated.runtime,
      fallbackReason: generated.fallbackReason,
      yail: generated.code,
    });
  }

  if (
    scope === 'project' &&
    propsInfo &&
    propsInfo.mainScreenName &&
    propsInfo.sourceSafe
  ) {
    const mainRelExists = screenEntries.some((entry) => entry.name === propsInfo.mainScreenName);
    const mainHasAi2Source =
      ai2CompileFailed && ai2ScreenNames.has(propsInfo.mainScreenName);
    if (!mainRelExists && !mainHasAi2Source) {
      errors.push(
        `${displayPath(projectRoot, propsInfo.propertiesPath)}: main screen "${propsInfo.mainScreenName}" has no matching .scm under source`
      );
    }
  }

  const assets = [];
  if (assetsDir) {
    let assetsStat = null;
    try {
      assetsStat = fs.lstatSync(assetsDir);
    } catch (err) {
      if (err.code !== 'ENOENT') {
        errors.push(`assets: cannot inspect directory (${err.message})`);
      }
    }
    if (assetsStat) {
      if (assetsStat.isSymbolicLink()) {
        errors.push('assets: directory must not be a symlink');
      } else if (!assetsStat.isDirectory()) {
        errors.push('assets: path is not a directory');
      } else {
        const walk = walkRegularFiles(assetsDir, projectRoot);
        errors.push(...walk.errors);
        for (const file of walk.files) {
          assets.push({ name: toPosix(path.relative(assetsDir, file.path)), size: file.size });
        }
      }
    }
  }

  for (const reference of assetReferences) {
    let reason = null;
    if (!assetsDir) {
      reason = 'assets directory is unavailable';
    } else if (
      reference.value.includes('\0') ||
      reference.value.includes('\\') ||
      reference.value.startsWith('/') ||
      /^[A-Za-z]:/.test(reference.value)
    ) {
      reason = 'asset reference is not a safe relative path';
    } else {
      const segments = reference.value.split('/');
      if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
        reason = 'asset reference is not a safe relative path';
      } else {
        const resolved = path.resolve(assetsDir, reference.value);
        if (isEscaping(assetsDir, resolved) || path.relative(assetsDir, resolved) === '') {
          reason = 'asset reference escapes assets directory';
        } else {
          try {
            const stat = fs.lstatSync(resolved);
            if (stat.isSymbolicLink()) {
              reason = 'asset reference is a symlink';
            } else if (!stat.isFile()) {
              reason = 'asset reference is not a regular file';
            }
          } catch (_) {
            reason = 'file not found';
          }
        }
      }
    }
    const exists = reason === null;
    if (!exists) {
      errors.push(
        `${reference.screen}: referenced asset ${JSON.stringify(reference.value)} is invalid ` +
          `(${reference.type} ${reference.component}.${reference.property}): ${reason}`
      );
    }
    reference.exists = exists;
  }

  return {
    ok: errors.length === 0 && (!options.strict || warnings.length === 0),
    strict: Boolean(options.strict),
    scope,
    target,
    projectRoot,
    propertiesPath,
    properties: propsInfo ? propsInfo.properties : null,
    standardLayout: propsInfo ? propsInfo.standardLayout : false,
    main: propsInfo ? propsInfo.main : null,
    packagePrefix: propsInfo ? propsInfo.packagePrefix : null,
    mainScreenName: propsInfo ? propsInfo.mainScreenName : null,
    sourceDir: propsInfo ? propsInfo.sourceDir : null,
    assetsDir,
    assets,
    assetReferences,
    screens,
    errors,
    warnings,
    lintWarnings,
  };
}

module.exports = { validateProject };
