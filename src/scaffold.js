'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { VENDOR_DIR } = require('./upstream');
const { readJavaProperties } = require('./properties');
const { PROJECT_CONFIG_FIELDS } = require('./project-config');
const { PREFIX, SUFFIX } = require('./scm');

const SIMPLE_COMPONENTS_PATH = path.join(VENDOR_DIR, 'simple_components.json');
const BUILD_INFO_PATH = path.join(VENDOR_DIR, 'simple_components_build_info.json');
const YAVERSION_PATH = path.join(
  VENDOR_DIR,
  'src',
  'components',
  'common',
  'YaVersion.java'
);

const APP_NAME_RE = /^[A-Za-z][A-Za-z0-9 _-]{0,63}$/;
const PACKAGE_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/;
const SCREEN_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const ASSET_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/;
// Hosted App Inventor (ai2.appinventor.mit.edu) currently warns when a form's
// YaVersion exceeds its production YOUNG_ANDROID_VERSION (239 as of
// 2026-12-23). The vendored master metadata may be ahead of production (240),
// so emit the hosted-compatible target by default while keeping the vendored
// version available for metadata checks and explicit --ya-version overrides.
const DEFAULT_COMPATIBLE_YAVERSION = '239';

const JAVA_KEYWORDS = new Set([
  'abstract',
  'assert',
  'boolean',
  'break',
  'byte',
  'case',
  'catch',
  'char',
  'class',
  'const',
  'continue',
  'default',
  'do',
  'double',
  'else',
  'enum',
  'extends',
  'final',
  'finally',
  'float',
  'for',
  'goto',
  'if',
  'implements',
  'import',
  'instanceof',
  'int',
  'interface',
  'long',
  'native',
  'new',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'short',
  'static',
  'strictfp',
  'super',
  'switch',
  'synchronized',
  'this',
  'throw',
  'throws',
  'transient',
  'try',
  'void',
  'volatile',
  'while',
  'true',
  'false',
  'null',
]);

const BLOCKLY_XML_NS = 'https://developers.google.com/blockly/xml';

function projectConfigDefault(key) {
  const field = PROJECT_CONFIG_FIELDS.find((item) => item.key === key);
  if (!field) {
    throw new Error(`Missing project config default for "${key}"`);
  }
  return field.defaultValue;
}

const DEFAULT_PROJECT_THEME = projectConfigDefault('theme');
const DEFAULT_PROJECT_SIZING = projectConfigDefault('sizing');
const EMPTY_BKY = `<xml xmlns="${BLOCKLY_XML_NS}"></xml>\n`;

function readYaConstant(source, name) {
  const match = source.match(
    new RegExp(`public\\s+static\\s+final\\s+int\\s+${name}\\s*=\\s*(\\d+)\\s*;`)
  );
  if (!match) {
    throw new Error(`Vendored upstream metadata is missing ${name} in ${YAVERSION_PATH}`);
  }
  return match[1];
}

/**
 * Derive scaffold version metadata from the vendored upstream files. The Form
 * $Version comes from simple_components.json and is cross-checked against
 * upstream YaVersion.java (and simple_components_build_info.json confirms the
 * Form runtime entry); YaVersion comes from upstream YaVersion.java.
 */
function resolveTargetYaVersion(requested, vendorYaVersion) {
  const value =
    requested === undefined || requested === null || String(requested).trim() === ''
      ? DEFAULT_COMPATIBLE_YAVERSION
      : String(requested).trim();
  if (!/^\d+$/.test(value) || Number(value) <= 0) {
    throw new Error(`Invalid YaVersion ${JSON.stringify(requested)}: expected a positive integer`);
  }
  if (Number(value) > Number(vendorYaVersion)) {
    throw new Error(
      `Unsupported YaVersion ${value}: vendored component metadata is version ${vendorYaVersion}`
    );
  }
  return value;
}

function loadScaffoldMetadata(options = {}) {
  const components = JSON.parse(fs.readFileSync(SIMPLE_COMPONENTS_PATH, 'utf8'));
  if (!Array.isArray(components)) {
    throw new Error('Vendored simple_components.json must be a JSON array');
  }
  const form = components.find((component) => component && component.name === 'Form');
  if (!form || form.version === undefined || form.version === null) {
    throw new Error('Vendored simple_components.json has no Form descriptor/version');
  }

  const buildInfo = JSON.parse(fs.readFileSync(BUILD_INFO_PATH, 'utf8'));
  if (!Array.isArray(buildInfo)) {
    throw new Error('Vendored simple_components_build_info.json must be a JSON array');
  }
  const formBuildInfo = buildInfo.find(
    (entry) =>
      entry &&
      (entry.type === form.type ||
        (typeof entry.type === 'string' && entry.type.endsWith('.Form')))
  );
  if (!formBuildInfo) {
    throw new Error('Vendored simple_components_build_info.json has no Form entry');
  }

  const yaSource = fs.readFileSync(YAVERSION_PATH, 'utf8');
  const vendorYaVersion = readYaConstant(yaSource, 'YOUNG_ANDROID_VERSION');
  const yaVersion = resolveTargetYaVersion(options.yaVersion, vendorYaVersion);
  const formComponentVersion = readYaConstant(yaSource, 'FORM_COMPONENT_VERSION');
  const formVersion = String(form.version);
  if (formVersion !== formComponentVersion) {
    throw new Error(
      `Vendored metadata drift: simple_components.json Form $Version ${formVersion} ` +
        `does not match YaVersion.java FORM_COMPONENT_VERSION ${formComponentVersion}`
    );
  }

  return {
    yaVersion,
    vendorYaVersion,
    formVersion,
    formComponentVersion,
    componentCount: components.length,
    buildInfoCount: buildInfo.length,
    formRuntimeType: form.type,
  };
}

function validateAppName(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error('AppName is required (--name <AppName>)');
  }
  if (name !== name.trim()) {
    throw new Error(
      `Invalid AppName ${JSON.stringify(name)}: must not have leading or trailing whitespace`
    );
  }
  if (!APP_NAME_RE.test(name)) {
    throw new Error(
      `Invalid AppName ${JSON.stringify(name)}: use 1-64 characters starting with a letter ` +
        'and containing only letters, digits, spaces, underscores, or hyphens'
    );
  }
  return name;
}

function validatePackageName(packageName) {
  if (typeof packageName !== 'string' || !PACKAGE_RE.test(packageName)) {
    throw new Error(
      `Invalid Java package name ${JSON.stringify(packageName)}: expected dot-separated ` +
        'Java identifiers such as com.example.app'
    );
  }
  for (const segment of packageName.split('.')) {
    if (JAVA_KEYWORDS.has(segment)) {
      throw new Error(
        `Invalid Java package name ${JSON.stringify(packageName)}: segment ` +
          `${JSON.stringify(segment)} is a Java keyword`
      );
    }
  }
  return packageName;
}

function defaultPackageForName(name) {
  const validated = validateAppName(name);
  let segment = validated.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!segment || /^[0-9]/.test(segment) || JAVA_KEYWORDS.has(segment)) {
    segment = `app${segment}`;
  }
  return `com.example.${segment}`;
}

function validateScreenName(name) {
  if (typeof name !== 'string' || !SCREEN_NAME_RE.test(name)) {
    throw new Error(
      `Invalid screen name ${JSON.stringify(name)}: use a letter followed by letters, ` +
        'digits, or underscores (for example Screen2 or SettingsScreen)'
    );
  }
  return name;
}

function validateAssetName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 255) {
    throw new Error(`Invalid asset name ${JSON.stringify(name)}: name must be 1-255 characters`);
  }
  if (
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('..') ||
    name === '.' ||
    name === '..' ||
    name.includes('\0')
  ) {
    throw new Error(
      `Invalid asset name ${JSON.stringify(name)}: path separators, "..", and control ` +
        'characters are not allowed'
    );
  }
  if (!ASSET_NAME_RE.test(name)) {
    throw new Error(
      `Invalid asset name ${JSON.stringify(name)}: use a safe aapt2-compatible filename ` +
        '(letters, digits, underscores, hyphens, and single dots; no spaces or leading dots)'
    );
  }
  return name;
}

function isWithin(root, candidate) {
  const rel = path.relative(root, candidate);
  return (
    rel !== '' &&
    rel !== '..' &&
    !rel.startsWith('..' + path.sep) &&
    !path.isAbsolute(rel)
  );
}

// Resolve symlinks on the nearest existing ancestor of `candidate` and verify
// it stays inside `root`. Catches writes redirected through a symlinked
// intermediate package directory even when the final path does not exist yet.
function isRealPathWithinExistingRoot(root, candidate) {
  let current = path.resolve(candidate);
  const realRoot = fs.realpathSync(root);
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
  const realCurrent = fs.realpathSync(current);
  const rel = path.relative(realRoot, realCurrent);
  return (
    rel === '' ||
    (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
  );
}

function generateUuid() {
  return crypto.randomBytes(4).readInt32BE(0).toString();
}

function renderScreenScm(screenName, metadata, uuid, options = {}) {
  const formObject = {
    YaVersion: metadata.yaVersion,
    Source: 'Form',
    Properties: {
      $Name: screenName,
      $Type: 'Form',
      $Version: metadata.formVersion,
      Uuid: uuid || generateUuid(),
      Title: screenName,
      ...(options.theme ? { Theme: options.theme } : {}),
      $Components: [],
    },
  };
  return PREFIX + JSON.stringify(formObject) + SUFFIX;
}

function renderProjectProperties(appName, packageName) {
  return [
    `main=${packageName}.Screen1`,
    `name=${appName}`,
    `aname=${appName}`,
    'source=../src',
    'assets=../assets',
    'build=../build',
    `sizing=${DEFAULT_PROJECT_SIZING}`,
    `theme=${DEFAULT_PROJECT_THEME}`,
    '',
  ].join('\n');
}

function findProjectProperties(root) {
  const candidates = [
    path.join(root, 'youngandroidproject', 'project.properties'),
    path.join(root, 'project.properties'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {
      // Try the next candidate.
    }
  }
  throw new Error(`project.properties not found in ${root}`);
}

function resolveProject(rootArg) {
  if (!rootArg) {
    throw new Error('Project directory is required (--root <project>)');
  }
  const root = path.resolve(rootArg);
  let stat;
  try {
    stat = fs.lstatSync(root);
  } catch (_) {
    throw new Error(`Project directory not found: ${rootArg}`);
  }
  if (stat.isSymbolicLink()) {
    throw new Error(`Project directory must not be a symlink: ${rootArg}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Project path is not a directory: ${rootArg}`);
  }

  const propertiesPath = findProjectProperties(root);
  const propertiesDir = path.dirname(propertiesPath);
  const standardLayout =
    path.basename(propertiesDir) === 'youngandroidproject' &&
    path.basename(propertiesPath) === 'project.properties';
  const projectRoot = standardLayout ? path.dirname(propertiesDir) : propertiesDir;
  const properties = readJavaProperties(propertiesPath);
  const main = properties.main;
  if (!main || !PACKAGE_RE.test(main)) {
    throw new Error(
      `${propertiesPath}: "main" must be a qualified form name such as com.example.app.Screen1`
    );
  }
  const lastDot = main.lastIndexOf('.');
  const packagePrefix = main.slice(0, lastDot);
  validatePackageName(packagePrefix);
  const mainScreenName = main.slice(lastDot + 1);
  if (!SCREEN_NAME_RE.test(mainScreenName)) {
    throw new Error(`${propertiesPath}: invalid main screen name ${JSON.stringify(mainScreenName)}`);
  }

  const sourceRel = properties.source || (standardLayout ? '../src' : 'src');
  const assetsRel = properties.assets || (standardLayout ? '../assets' : 'assets');
  const sourceDir = path.resolve(propertiesDir, sourceRel);
  const assetsDir = path.resolve(propertiesDir, assetsRel);
  for (const [label, dir] of [
    ['source', sourceDir],
    ['assets', assetsDir],
  ]) {
    if (!isWithin(projectRoot, dir)) {
      throw new Error(
        `${propertiesPath}: "${label}" path escapes project root (${label === 'source' ? sourceRel : assetsRel})`
      );
    }
  }
  const sourceStat = safeLstat(sourceDir);
  if (!sourceStat || !sourceStat.isDirectory() || sourceStat.isSymbolicLink()) {
    throw new Error(
      `${propertiesPath}: source directory is missing or not a safe directory (${sourceRel})`
    );
  }
  const assetsStat = safeLstat(assetsDir);
  if (assetsStat && (!assetsStat.isDirectory() || assetsStat.isSymbolicLink())) {
    throw new Error(
      `${propertiesPath}: assets path is not a safe directory (${assetsRel})`
    );
  }

  return {
    root,
    projectRoot,
    propertiesPath,
    properties,
    main,
    packagePrefix,
    mainScreenName,
    sourceDir,
    assetsDir,
  };
}

function safeLstat(target) {
  try {
    return fs.lstatSync(target);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function ensureEmptyTarget(dir) {
  const target = path.resolve(dir);
  const stat = safeLstat(target);
  if (stat) {
    if (stat.isSymbolicLink()) {
      throw new Error(`Target path must not be a symlink: ${dir}`);
    }
    if (!stat.isDirectory()) {
      throw new Error(`Target exists and is not a directory: ${dir}`);
    }
    if (fs.readdirSync(target).length > 0) {
      throw new Error(`Refusing to initialize non-empty directory: ${dir}`);
    }
  } else {
    fs.mkdirSync(target, { recursive: true });
  }
  return target;
}

function initProject(options = {}) {
  const appName = validateAppName(options.name);
  const packageName = validatePackageName(
    options.packageName || defaultPackageForName(appName)
  );
  if (!options.dir) {
    throw new Error('init requires a target directory');
  }
  const metadata = loadScaffoldMetadata({ yaVersion: options.yaVersion });
  const projectDir = ensureEmptyTarget(options.dir);
  const packageDir = path.join(projectDir, 'src', ...packageName.split('.'));
  const youngAndroidDir = path.join(projectDir, 'youngandroidproject');
  const propertiesPath = path.join(youngAndroidDir, 'project.properties');
  const screenScmPath = path.join(packageDir, 'Screen1.scm');
  const screenBkyPath = path.join(packageDir, 'Screen1.bky');
  const assetsDir = path.join(projectDir, 'assets');

  fs.mkdirSync(youngAndroidDir, { recursive: true });
  fs.mkdirSync(packageDir, { recursive: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(propertiesPath, renderProjectProperties(appName, packageName), 'utf8');
  fs.writeFileSync(
    screenScmPath,
    renderScreenScm('Screen1', metadata, null, { theme: DEFAULT_PROJECT_THEME }),
    'utf8'
  );
  fs.writeFileSync(screenBkyPath, EMPTY_BKY, 'utf8');

  return {
    projectDir,
    appName,
    packageName,
    main: `${packageName}.Screen1`,
    metadata,
    propertiesPath,
    screenScmPath,
    screenBkyPath,
    assetsDir,
  };
}

function findExistingScreen(sourceDir, screenName) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(sourceDir, entry.name);
    if (entry.isDirectory()) {
      const found = findExistingScreen(full, screenName);
      if (found) {
        return found;
      }
    } else if (entry.isFile() && entry.name === `${screenName}.scm`) {
      return full;
    }
  }
  return null;
}

function addScreen(options = {}) {
  const screenName = validateScreenName(options.name);
  const project = resolveProject(options.root);
  const existing = findExistingScreen(project.sourceDir, screenName);
  if (existing) {
    throw new Error(`Screen ${screenName} already exists: ${existing}`);
  }
  const metadata = loadScaffoldMetadata({ yaVersion: options.yaVersion });
  const packageDir = path.join(project.sourceDir, ...project.packagePrefix.split('.'));
  const screenScmPath = path.join(packageDir, `${screenName}.scm`);
  const screenBkyPath = path.join(packageDir, `${screenName}.bky`);
  if (!isWithin(project.sourceDir, screenScmPath)) {
    throw new Error(`Refusing to write screen outside source directory: ${screenName}`);
  }
  if (!isRealPathWithinExistingRoot(project.sourceDir, packageDir)) {
    throw new Error(`Refusing to write screen outside source directory: ${screenName}`);
  }
  if (safeLstat(screenScmPath)) {
    throw new Error(`Screen file for ${screenName} already exists: ${screenScmPath}`);
  }
  if (safeLstat(screenBkyPath)) {
    throw new Error(`Blocks file for screen ${screenName} already exists: ${screenBkyPath}`);
  }
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    screenScmPath,
    renderScreenScm(screenName, metadata, null, {
      theme: project.properties.theme || DEFAULT_PROJECT_THEME,
    }),
    'utf8'
  );
  fs.writeFileSync(screenBkyPath, EMPTY_BKY, 'utf8');
  return {
    projectDir: project.projectRoot,
    screenName,
    packageName: `${project.packagePrefix}.${screenName}`,
    screenScmPath,
    screenBkyPath,
    metadata,
  };
}

function addAsset(options = {}) {
  const sourceArg = options.file;
  if (!sourceArg) {
    throw new Error('add-asset requires a source file');
  }
  const sourcePath = path.resolve(sourceArg);
  let sourceStat;
  try {
    sourceStat = fs.statSync(sourcePath);
  } catch (_) {
    throw new Error(`Source asset file not found: ${sourceArg}`);
  }
  if (!sourceStat.isFile()) {
    throw new Error(`Source asset is not a regular file: ${sourceArg}`);
  }
  const targetName = validateAssetName(
    options.name === undefined ? path.basename(sourcePath) : options.name
  );
  const project = resolveProject(options.root);
  const assetsDir = project.assetsDir;
  if (!isWithin(project.projectRoot, assetsDir)) {
    throw new Error(`Refusing to write asset outside project: ${assetsDir}`);
  }
  const existingAssetsStat = safeLstat(assetsDir);
  if (existingAssetsStat && !existingAssetsStat.isDirectory()) {
    throw new Error(`Assets path is not a directory: ${assetsDir}`);
  }
  fs.mkdirSync(assetsDir, { recursive: true });
  const targetPath = path.resolve(assetsDir, targetName);
  if (!isWithin(assetsDir, targetPath) || path.dirname(targetPath) !== assetsDir) {
    throw new Error(
      `Refusing to write asset outside assets directory: ${JSON.stringify(targetName)}`
    );
  }
  const existingTargetStat = safeLstat(targetPath);
  if (existingTargetStat) {
    if (existingTargetStat.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite symlink asset target: ${targetPath}`);
    }
    if (!existingTargetStat.isFile()) {
      throw new Error(`Asset target exists and is not a regular file: ${targetPath}`);
    }
    if (options.force !== true) {
      throw new Error(
        `Asset already exists: ${targetPath}. Pass --force to overwrite it.`
      );
    }
  }
  // Copy into a sibling temp file, then atomically rename over the target so
  // an interrupted copy never leaves a truncated/partial asset behind.
  const tempPath = path.join(
    assetsDir,
    `.ai2cli-add-asset-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`
  );
  try {
    fs.copyFileSync(sourcePath, tempPath);
    fs.renameSync(tempPath, targetPath);
  } catch (err) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch (_) {
      // Best-effort cleanup of the temp file.
    }
    throw err;
  }
  return {
    projectDir: project.projectRoot,
    assetsDir,
    targetPath,
    name: targetName,
    bytes: sourceStat.size,
  };
}

module.exports = {
  EMPTY_BKY,
  DEFAULT_COMPATIBLE_YAVERSION,
  loadScaffoldMetadata,
  defaultPackageForName,
  validateAppName,
  validatePackageName,
  validateScreenName,
  validateAssetName,
  renderScreenScm,
  renderProjectProperties,
  initProject,
  addScreen,
  addAsset,
  resolveProject,
  isWithin,
};
