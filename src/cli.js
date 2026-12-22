'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { generateYail } = require('./generate');
const { createPreviewBridge } = require('./preview-companion');
const { UPSTREAM_COMMIT } = require('./upstream');
const { readJavaProperties } = require('./properties');
const { validateProject } = require('./validate');
const { lintTarget, formatIssue } = require('./lint');
const { exportAia, importAia } = require('./archive');
const { findComponent, formatComponentList, formatComponentDescriptor } = require('./describe');
const { buildProject } = require('./build');
const { initProject, addScreen, addAsset } = require('./scaffold');
const { inspectTarget, runDoctor } = require('./inspect');
const { addExtension, loadExternalComponents } = require('./extensions');
const { compileTarget } = require('./dsl');

const VERSION = require('../package.json').version;
const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'vendor']);

function usage() {
  return [
    'ai2cli - headless local-file App Inventor CLI (scaffolding, inspection, YAIL, preview, release build)',
    '',
    'Usage:',
    '  ai2cli init <dir> --name <AppName> [--package <com.example.app>]',
    '  ai2cli add-screen <ScreenName> --root <project>',
    '  ai2cli add-asset <file> --root <project> [--name <targetName>]',
    '  ai2cli add-extension <file.aix> --root <project>',
    '  ai2cli compile <project-dir | file.ai2> [options]  (compile .ai2 DSL to .scm/.bky)',
    '  ai2cli tree <project-dir | .scm> [options]        (alias: inspect)',
    '  ai2cli doctor [options]                           (read-only environment check)',
    '  ai2cli generate-yail <target> [options]',
    '  ai2cli generate-yail --screen <Screen> [--root <dir>] [options]',
    '  ai2cli preview <target> [options]',
    '  ai2cli validate <project-dir | .scm> [options]   (alias: check)',
    '  ai2cli lint <project-dir | .scm> [--strict] [--json]',
    '  ai2cli export <project-dir> [--out <file.aia>] [--no-yail] [options]',
    '  ai2cli import <file.aia> --out <project-dir> [options]',
    '  ai2cli describe [ComponentName] [--root <project>] (list components or show metadata/templates)',
    '  ai2cli build <project-dir | .aia> [--apk | --aab] [--out <file>] [options]',
    '',
    'Target can be:',
    '  - a .scm file (its sibling .bky and .yail are used by default)',
    '  - a project directory (searched under src/ for <screen>.scm)',
    '  - a screen name such as Screen1 (searched under the current directory)',
    '',
    'Options:',
    '  --screen <name>     Screen name used for directory/name targets (default: Screen1)',
    '  --root <dir>        Project directory to search for a screen name, or',
    '                      the project root for add-screen/add-asset',
    '  --bky <path>        Blocks file (default: sibling .bky of the .scm)',
    '  --package <name>    Package/qualified form name for define-form',
    '                      (default: "main" from youngandroidproject/project.properties)',
    '  --name <name>       AppName for init, or target filename for add-asset',
    '  --out <path>        Output path: .yail for generate-yail (default: sibling .yail);',
    '                      .aia for export (default: <project-dir>.aia); extracted project',
    '                      directory for import (required)',
    '  --no-yail           Export only: omit fresh generated .yail from the .aia archive',
    '  --aia               Explicit .aia output format for export (default)',
    '  --apk               Build format: APK (default for build)',
    '  --aab               Build format: Android App Bundle (build only)',
    '  --dex-cache <dir>   Build only: shared dex cache directory for warm rebuilds',
    '                      (default: .toolchain/dex-cache)',
    '  --keystore <file>   Build only: sign with this keystore by injecting it as',
    '                      android.keystore into the temporary .aia input',
    '                      (upstream alias AndroidKey, store/key password "android")',
    '  --toolchain <dir>   Build and doctor: staged buildserver toolchain directory',
    '                      (default: .toolchain/buildserver or AI2CLI_TOOLCHAIN)',
    '  --java <path>       Doctor only: java executable (default: AI2CLI_JAVA/JAVA_HOME/PATH/auto)',
    '  --ant <path>        Doctor only: ant executable (default: AI2CLI_ANT/ANT_HOME/PATH/auto)',
    '  --user-name <name>  Build only: buildserver user name for debug key CN',
    '                      (default: ai2cli)',
    '  --repl              Generate REPL-style YAIL instead of app YAIL',
    '  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)',
    '  --verbose           Forward engine/browser logs to stderr',
    '  --strict            Fail on warnings (lint and validate)',
    '  --json              Lint only: print structured JSON results',
    '',
    'Preview options:',
    '  --port <n>          Loopback/LAN HTTP port for the preview bridge (default: 8000)',
    '  --lan               Bind all interfaces and require the session code off-loopback',
    '  --code <code>       Session code for --lan (default: random six letters)',
    '  --usb               Configure adb reverse/forward and launch Companion direct mode',
    '  --device <serial>   ADB device serial when more than one device is connected',
    '  --adb <path>        adb executable path for preview --usb and doctor',
    '                      (default: adb or AI2CLI_ADB)',
    '  --companion-url <u> Push to a Companion HTTPD at this URL (default: 127.0.0.1:8001)',
    '  --no-watch          Do not watch project files for live reload',
    '  --no-push           Serve before/without pushing to a Companion',
    '  -h, --help          Show this help',
    '  -V, --version       Show version',
    '',
    'Environment:',
    '  AI2CLI_CHROME       Chrome/Chromium executable for the chromium fallback runtime',
    '  AI2CLI_TOOLCHAIN    Staged buildserver toolchain directory',
    '  AI2CLI_JAVA         Java executable for the buildserver (else JAVA_HOME/PATH/auto)',
    '  AI2CLI_ANT          Ant executable for doctor/provisioning (else ANT_HOME/PATH/auto)',
    '  AI2CLI_DEX_CACHE    Shared dex cache directory for warm rebuilds',
  ].join('\n');
}

function parseArgs(argv) {
  const opts = {
    runtime: 'auto',
    screen: 'Screen1',
    screenExplicit: false,
    forRepl: false,
    verbose: false,
    lan: false,
    usb: false,
    watch: true,
    push: true,
    includeYail: true,
    aia: false,
    buildExt: 'apk',
    strict: false,
    json: false,
  };
  const positional = [];
  let apkFlag = false;
  let aabFlag = false;
  const need = (name, value) => {
    if (value === undefined || value.startsWith('-')) {
      throw new Error(`Option ${name} requires a value`);
    }
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-V':
      case '--version':
        opts.version = true;
        break;
      case '--screen':
        opts.screen = need(arg, argv[++i]);
        opts.screenExplicit = true;
        break;
      case '--root':
        opts.root = need(arg, argv[++i]);
        break;
      case '--bky':
        opts.bky = need(arg, argv[++i]);
        break;
      case '--package':
        opts.packageName = need(arg, argv[++i]);
        break;
      case '--name':
        opts.name = need(arg, argv[++i]);
        break;
      case '--out':
        opts.out = need(arg, argv[++i]);
        break;
      case '--no-yail':
        opts.includeYail = false;
        break;
      case '--aia':
        opts.aia = true;
        break;
      case '--apk':
        if (aabFlag) {
          throw new Error('Options --apk and --aab cannot be used together');
        }
        apkFlag = true;
        opts.buildExt = 'apk';
        break;
      case '--aab':
        if (apkFlag) {
          throw new Error('Options --apk and --aab cannot be used together');
        }
        aabFlag = true;
        opts.buildExt = 'aab';
        break;
      case '--dex-cache':
        opts.dexCacheDir = need(arg, argv[++i]);
        break;
      case '--keystore':
        opts.keystore = need(arg, argv[++i]);
        break;
      case '--toolchain':
        opts.toolchain = need(arg, argv[++i]);
        break;
      case '--java':
        opts.java = need(arg, argv[++i]);
        break;
      case '--ant':
        opts.ant = need(arg, argv[++i]);
        break;
      case '--user-name':
        opts.userName = need(arg, argv[++i]);
        break;
      case '--runtime':
        opts.runtime = need(arg, argv[++i]);
        break;
      case '--repl':
        opts.forRepl = true;
        break;
      case '--verbose':
        opts.verbose = true;
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--port': {
        const value = Number(need(arg, argv[++i]));
        if (!Number.isInteger(value) || value < 0 || value > 65535) {
          throw new Error(`Invalid --port value: ${value}`);
        }
        opts.port = value;
        break;
      }
      case '--lan':
        opts.lan = true;
        break;
      case '--code':
        opts.sessionCode = need(arg, argv[++i]);
        break;
      case '--usb':
        opts.usb = true;
        break;
      case '--device':
        opts.device = need(arg, argv[++i]);
        break;
      case '--adb':
        opts.adb = need(arg, argv[++i]);
        break;
      case '--companion-url':
        opts.companionUrl = need(arg, argv[++i]);
        break;
      case '--no-watch':
        opts.watch = false;
        break;
      case '--no-push':
        opts.push = false;
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(`Unknown option: ${arg}`);
        }
        positional.push(arg);
    }
  }
  return { positional, opts };
}

function walkForFile(dir, filename, depth = 0) {
  if (depth > 12) {
    return [];
  }
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return [];
  }
  const matches = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      matches.push(...walkForFile(path.join(dir, entry.name), filename, depth + 1));
    } else if (entry.isFile() && entry.name === filename) {
      matches.push(path.join(dir, entry.name));
    }
  }
  return matches;
}

function resolveInDirectory(root, screen) {
  const candidates = [path.join(root, 'src'), root];
  const seen = new Set();
  const matches = [];
  for (const base of candidates) {
    if (!fs.existsSync(base)) {
      continue;
    }
    for (const match of walkForFile(base, `${screen}.scm`)) {
      const resolved = path.resolve(match);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        matches.push(resolved);
      }
    }
  }
  if (matches.length === 0) {
    return null;
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple ${screen}.scm files found under ${root}:\n  ` +
        matches.join('\n  ') +
        '\nPass the .scm path directly or narrow with --root.'
    );
  }
  return { scmPath: matches[0] };
}

function resolveTarget(target, opts) {
  if (!target) {
    if (opts.root) {
      const found = resolveInDirectory(path.resolve(opts.root), opts.screen);
      if (found) return found;
      throw new Error(`No ${opts.screen}.scm found under ${path.resolve(opts.root)}`);
    }
    throw new Error('Missing target. Provide a .scm path, project directory, or screen name.');
  }
  const absolute = path.resolve(target);
  if (fs.existsSync(absolute)) {
    const stat = fs.statSync(absolute);
    if (stat.isDirectory()) {
      const found = resolveInDirectory(absolute, opts.screen);
      if (!found) {
        throw new Error(`No ${opts.screen}.scm found under ${absolute}`);
      }
      return found;
    }
    return { scmPath: absolute };
  }
  // Convenience: "generate-yail Screen1" resolves the screen name under the
  // current directory (or --root).
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target) && !target.includes(path.sep)) {
    const root = opts.root ? path.resolve(opts.root) : process.cwd();
    const found = resolveInDirectory(root, target);
    if (found) {
      return found;
    }
  }
  throw new Error(`Target not found: ${target}`);
}

function findProjectProperties(scmPath) {
  let dir = path.dirname(scmPath);
  for (let i = 0; i < 10; i++) {
    for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
      const candidate = path.join(dir, rel);
      if (fs.existsSync(candidate)) {
        return candidate;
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

function findProjectPropertiesFromDir(startDir) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i++) {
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

function resolveProjectLayout(propertiesFile) {
  if (!propertiesFile) {
    return { projectRoot: null, sourceDir: null, assetsDir: null };
  }
  const propsDir = path.dirname(propertiesFile);
  const standard =
    path.basename(propsDir) === 'youngandroidproject' &&
    path.basename(propertiesFile) === 'project.properties';
  const projectRoot = standard ? path.dirname(propsDir) : propsDir;
  const props = readJavaProperties(propertiesFile);
  const sourceRel = props.source || (standard ? '../src' : 'src');
  const assetsRel = props.assets || (standard ? '../assets' : 'assets');
  return {
    projectRoot,
    sourceDir: path.resolve(propsDir, sourceRel),
    assetsDir: path.resolve(propsDir, assetsRel),
  };
}

function resolveAssetsDir(scmPath, propertiesFile) {
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.assets) {
      return path.resolve(path.dirname(propertiesFile), props.assets);
    }
    return path.resolve(path.dirname(propertiesFile), '..', 'assets');
  }
  let dir = path.dirname(scmPath);
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, 'assets');
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return path.join(path.dirname(scmPath), 'assets');
}

function lanAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

function resolvePackageName(scmPath, opts) {
  if (opts.packageName) {
    return opts.packageName;
  }
  const propertiesFile = findProjectProperties(scmPath);
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.main) {
      const screenName = path.basename(scmPath, path.extname(scmPath));
      const lastDot = props.main.lastIndexOf('.');
      const mainScreen = lastDot === -1 ? props.main : props.main.slice(lastDot + 1);
      if (mainScreen === screenName || lastDot === -1) {
        return props.main;
      }
      return `${props.main.slice(0, lastDot)}.${screenName}`;
    }
  }
  throw new Error(
    'Package name is required. Pass --package <name>, or provide a project with ' +
      'youngandroidproject/project.properties containing main=<qualified form name>.'
  );
}

async function main(argv) {
  const { positional, opts } = parseArgs(argv);
  if (opts.help) {
    console.log(usage());
    return 0;
  }
  if (opts.version) {
    console.log(`ai2cli ${VERSION} (appinventor-sources ${UPSTREAM_COMMIT})`);
    return 0;
  }
  if (positional.length === 0) {
    console.log(usage());
    return 1;
  }
  const [command, target, ...extra] = positional;
  if (extra.length > 0) {
    throw new Error(`Unexpected extra argument(s): ${extra.join(' ')}`);
  }
  if (command === 'init') {
    return runInit(target, opts);
  }
  if (command === 'add-screen') {
    return runAddScreen(target, opts);
  }
  if (command === 'add-asset') {
    return runAddAsset(target, opts);
  }
  if (command === 'add-extension') {
    return runAddExtension(target, opts);
  }
  if (command === 'compile') {
    return runCompile(target, opts);
  }
  if (command === 'tree' || command === 'inspect') {
    return runTree(target, opts);
  }
  if (command === 'doctor') {
    return runDoctorCommand(opts);
  }
  if (command === 'preview') {
    return runPreview(target, opts);
  }
  if (command === 'validate' || command === 'check') {
    return runValidate(target, opts);
  }
  if (command === 'lint') {
    return runLint(target, opts);
  }
  if (command === 'export') {
    return runExport(target, opts);
  }
  if (command === 'import') {
    return runImport(target, opts);
  }
  if (command === 'describe') {
    return runDescribe(target, opts);
  }
  if (command === 'build') {
    return runBuild(target, opts);
  }
  if (command !== 'generate-yail') {
    throw new Error(`Unknown command: ${command}\n\n${usage()}`);
  }

  const { scmPath } = resolveTarget(target, opts);
  const bkyPath = opts.bky
    ? path.resolve(opts.bky)
    : scmPath.replace(/\.scm$/i, '.bky');
  if (!fs.existsSync(bkyPath)) {
    throw new Error(`Blocks file not found: ${bkyPath}. Pass --bky <path>.`);
  }
  const packageName = resolvePackageName(scmPath, opts);
  const outPath = opts.out ? path.resolve(opts.out) : scmPath.replace(/\.scm$/i, '.yail');

  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName,
    outPath,
    forRepl: opts.forRepl,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });

  const components = result.components
    .filter((component) => component.type !== 'Form')
    .map((component) => component.name + ':' + component.type);
  console.log(`Generated ${result.outPath}`);
  console.log(`  form: ${result.formName}`);
  console.log(`  package: ${result.packageName}`);
  console.log(
    `  runtime: ${result.runtime}` +
      (result.fallbackReason ? ` (fallback: ${result.fallbackReason})` : '')
  );
  console.log(`  blocks: ${result.blockCount} (top-level ${result.topLevelBlockCount})`);
  console.log(`  components: ${components.length ? components.join(', ') : '(none)'}`);
  return 0;
}

async function runInit(target, opts) {
  if (!target) {
    throw new Error('init requires a target directory');
  }
  if (!opts.name) {
    throw new Error('init requires --name <AppName>');
  }
  const result = initProject({
    dir: target,
    name: opts.name,
    packageName: opts.packageName,
  });
  console.log(`Initialized ${result.appName} at ${result.projectDir}`);
  console.log(`  package: ${result.packageName}`);
  console.log(`  main: ${result.main}`);
  console.log(
    `  metadata: YaVersion ${result.metadata.yaVersion}, Form $Version ${result.metadata.formVersion}`
  );
  return runValidate(result.projectDir, opts);
}

async function runAddScreen(screenName, opts) {
  if (!screenName) {
    throw new Error('add-screen requires a screen name');
  }
  if (!opts.root) {
    throw new Error('add-screen requires --root <project>');
  }
  const result = addScreen({ root: opts.root, name: screenName });
  console.log(`Added screen ${result.screenName} to ${result.screenScmPath}`);
  console.log(`  package: ${result.packageName}`);
  return runValidate(result.projectDir, opts);
}

function runAddAsset(file, opts) {
  if (!file) {
    throw new Error('add-asset requires a source file');
  }
  if (!opts.root) {
    throw new Error('add-asset requires --root <project>');
  }
  const result = addAsset({
    root: opts.root,
    file,
    name: opts.name,
  });
  console.log(`Added asset ${result.name} to ${result.targetPath}`);
  console.log(`  bytes: ${result.bytes}`);
  return 0;
}

function runAddExtension(file, opts) {
  if (!file) {
    throw new Error('add-extension requires a .aix file');
  }
  if (!opts.root) {
    throw new Error('add-extension requires --root <project>');
  }
  const result = addExtension({ root: opts.root, file });
  console.log(`Added extension ${result.package} to ${result.targetDir}`);
  for (const component of result.components) {
    console.log(`  component: ${component.name} ($Version ${component.version})`);
    console.log(`  type: ${component.type}`);
  }
  console.log(`  files: ${result.files.length}`);
  return 0;
}

function runTree(target, opts) {
  if (!target) {
    throw new Error('tree requires a project directory or .scm file');
  }
  process.stdout.write(inspectTarget(target));
  return 0;
}

function runDoctorCommand(opts) {
  const result = runDoctor({
    adbPath: opts.adb,
    toolchainDir: opts.toolchain,
    javaPath: opts.java,
    antPath: opts.ant,
  });
  for (const line of result.lines) {
    console.log(line);
  }
  return result.ok ? 0 : 1;
}

function printUsbManualSteps(port) {
  console.log('  Loopback-only server. To connect a phone over USB, rerun with --usb, or manually:');
  console.log(`    adb reverse tcp:${port} tcp:${port}`);
  console.log('    adb forward tcp:8001 tcp:8001');
  console.log(
    '    adb shell am start -a android.intent.action.VIEW -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true'
  );
}

function printValidationReport(result) {
  const scopeLabel = result.scope === 'screen' ? 'screen' : 'project';
  console.log(
    `${result.ok ? 'Validation OK' : 'Validation FAILED'}: ${result.target} (${scopeLabel})`
  );
  if (result.propertiesPath) {
    const rel = path.relative(result.projectRoot, result.propertiesPath);
    console.log(`  properties: ${rel && !rel.startsWith('..') ? rel : result.propertiesPath}`);
    if (result.main) {
      console.log(`  main: ${result.main}`);
    }
  }
  for (const screen of result.screens) {
    console.log(
      `  screen ${screen.name}: OK (package ${screen.packageName}, runtime ${screen.runtime}, ` +
        `blocks ${screen.blockCount}, components ${screen.components.length})`
    );
  }
  if (result.assets.length > 0 || result.assetReferences.length > 0) {
    console.log(
      `  assets: ${result.assets.length} file(s), ${result.assetReferences.length} reference(s)`
    );
  }
  for (const warning of result.warnings) {
    console.log(`  warning: ${warning}`);
  }
  for (const error of result.errors) {
    console.error(`  error: ${error}`);
  }
}

async function runValidate(target, opts) {
  if (!target) {
    throw new Error('validate requires a project directory or .scm file');
  }
  const result = await validateProject({
    target,
    packageName: opts.packageName,
    runtime: opts.runtime,
    verbose: opts.verbose,
    strict: opts.strict,
  });
  printValidationReport(result);
  return result.ok ? 0 : 1;
}

function runLint(target, opts) {
  if (!target) {
    throw new Error('lint requires a project directory or .scm file');
  }
  const result = lintTarget(target);
  const failed = result.errors.length > 0 || (opts.strict && result.warnings.length > 0);
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: !failed,
          strict: Boolean(opts.strict),
          target: result.target,
          scope: result.scope,
          screens: result.screens.length,
          warningCount: result.warnings.length,
          warnings: result.warnings,
          errors: result.errors,
        },
        null,
        2
      )
    );
    return failed ? 1 : 0;
  }
  const scopeLabel = result.scope === 'screen' ? 'screen' : 'project';
  if (result.errors.length > 0) {
    console.log(`Lint FAILED: ${result.target} (${scopeLabel})`);
  } else if (result.warnings.length > 0) {
    const label = opts.strict ? 'Lint FAILED (strict warnings)' : 'Lint warnings';
    console.log(
      `${label}: ${result.target} (${result.warnings.length} warning(s), ` +
        `${result.screens.length} screen(s))`
    );
  } else {
    console.log(`Lint OK: ${result.target} (${scopeLabel}, ${result.screens.length} screen(s))`);
  }
  for (const issue of result.warnings) {
    console.log(`  warning: ${formatIssue(issue)}`);
  }
  for (const error of result.errors) {
    console.error(`  error: ${error}`);
  }
  return failed ? 1 : 0;
}

async function runCompile(target, opts) {
  if (!target) {
    throw new Error('compile requires a project directory or .ai2 file');
  }
  const result = await compileTarget(target, {
    strict: opts.strict,
    runtime: opts.runtime,
    verbose: opts.verbose,
    packageName: opts.packageName,
  });
  console.log(`Compiled ${result.screens.length} screen(s) from .ai2`);
  const displayBase = result.projectDir || path.dirname(result.screens[0].scmPath);
  for (const screen of result.screens) {
    console.log(`  screen ${screen.screenName}:`);
    console.log(`    scm: ${screen.scmPath}`);
    console.log(`    bky: ${screen.bkyPath}`);
    console.log(
      `    modules (${screen.modules.length}): ` +
        screen.modules
          .map((file) => {
            const rel = path.relative(displayBase, file);
            return rel && !rel.startsWith('..' + path.sep) && rel !== '..' ? rel : file;
          })
          .join(', ')
    );
  }
  printValidationReport(result.validation);
  const lint = result.lint;
  const lintFailed = lint.errors.length > 0 || (opts.strict && lint.warnings.length > 0);
  const scopeLabel = lint.scope === 'screen' ? 'screen' : 'project';
  if (lint.errors.length > 0) {
    console.log(`Lint FAILED: ${lint.target} (${scopeLabel})`);
  } else if (lint.warnings.length > 0) {
    const label = opts.strict ? 'Lint FAILED (strict warnings)' : 'Lint warnings';
    console.log(
      `${label}: ${lint.target} (${lint.warnings.length} warning(s), ` +
        `${lint.screens.length} screen(s))`
    );
  } else {
    console.log(`Lint OK: ${lint.target} (${scopeLabel}, ${lint.screens.length} screen(s))`);
  }
  for (const issue of lint.warnings) {
    console.log(`  warning: ${formatIssue(issue)}`);
  }
  for (const error of lint.errors) {
    console.error(`  error: ${error}`);
  }
  return result.ok && !lintFailed ? 0 : 1;
}

async function runExport(target, opts) {
  if (!target) {
    throw new Error('export requires a project directory');
  }
  const result = await exportAia({
    projectDir: target,
    outPath: opts.out,
    includeYail: opts.includeYail,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });
  console.log(`Exported ${result.outPath}`);
  console.log(`  screens: ${result.screens}`);
  console.log(`  assets: ${result.assets}`);
  console.log(
    `  yail: ${result.includeYail ? 'fresh app-mode (forRepl=false)' : 'omitted (--no-yail)'}`
  );
  console.log(`  entries: ${result.entries.length}`);
  console.log(`  bytes: ${result.bytes}`);
  return 0;
}

async function runImport(target, opts) {
  if (!target) {
    throw new Error('import requires an .aia archive path');
  }
  if (!opts.out) {
    throw new Error('import requires --out <project-dir>');
  }
  const result = await importAia({
    aiaPath: target,
    outDir: opts.out,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });
  console.log(`Imported ${target} -> ${result.outDir}`);
  console.log(`  entries: ${result.entries.length}`);
  console.log(`  screens: ${result.validation.screens.length}`);
  console.log(`  assets: ${result.validation.assets.length}`);
  console.log('Validation OK');
  return 0;
}

async function runBuild(target, opts) {
  if (!target) {
    throw new Error('build requires a project directory or .aia archive');
  }
  const result = await buildProject({
    target,
    ext: opts.buildExt || 'apk',
    outPath: opts.out,
    keystorePath: opts.keystore,
    toolchainDir: opts.toolchain,
    userName: opts.userName,
    dexCacheDir: opts.dexCacheDir,
    runtime: opts.runtime,
    verbose: opts.verbose,
    log: (message) => console.log(`[build] ${message}`),
  });
  console.log(`Built ${result.outPath}`);
  console.log(`  format: ${result.ext}`);
  console.log(`  project: ${result.projectName}`);
  console.log(
    `  input: ${result.inputType === 'project' ? 'validated project directory' : 'prepackaged .aia'}`
  );
  if (result.yailMode) {
    console.log(`  yail: ${result.yailMode}`);
  }
  console.log(`  signing: ${result.keystore}`);
  console.log(`  bytes: ${result.bytes}`);
  console.log(`  time: ${(result.durationMs / 1000).toFixed(1)}s`);
  return 0;
}

function runDescribe(name, opts = {}) {
  const root = opts.root ? path.resolve(opts.root) : null;
  const external = root ? loadExternalComponents(root) : { components: [] };
  if (!name) {
    console.log(formatComponentList(external.components));
    return 0;
  }
  const component = findComponent(name, external.components);
  if (!component) {
    throw new Error(
      `Unknown component: ${name}. Run "ai2cli describe" to list available components.`
    );
  }
  console.log(formatComponentDescriptor(component));
  return 0;
}

async function runPreview(target, opts) {
  // Determine the project properties before resolving the target so preview
  // defaults to the main screen from project.properties (not always Screen1).
  let baseDir = null;
  if (target) {
    const absoluteTarget = path.resolve(target);
    if (fs.existsSync(absoluteTarget)) {
      const stat = fs.statSync(absoluteTarget);
      baseDir = stat.isDirectory() ? absoluteTarget : path.dirname(absoluteTarget);
    }
  }
  if (!baseDir && opts.root) {
    baseDir = path.resolve(opts.root);
  }
  if (!baseDir) {
    baseDir = process.cwd();
  }
  const propsForPreview = findProjectPropertiesFromDir(baseDir);
  const previewProps = propsForPreview ? readJavaProperties(propsForPreview) : {};
  let mainScreenName = null;
  let packagePrefix = null;
  if (previewProps.main && previewProps.main.includes('.')) {
    const lastDot = previewProps.main.lastIndexOf('.');
    packagePrefix = previewProps.main.slice(0, lastDot);
    mainScreenName = previewProps.main.slice(lastDot + 1);
  }

  let selectedScreen = opts.screen;
  if (!opts.screenExplicit && target) {
    const absoluteTarget = path.resolve(target);
    if (fs.existsSync(absoluteTarget)) {
      if (fs.statSync(absoluteTarget).isFile() && /\.scm$/i.test(absoluteTarget)) {
        selectedScreen = path.basename(absoluteTarget, path.extname(absoluteTarget));
      }
    } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target) && !target.includes(path.sep)) {
      selectedScreen = target;
    }
  }
  if (!opts.screenExplicit && !selectedScreen) {
    selectedScreen = mainScreenName || 'Screen1';
  }
  if (!opts.screenExplicit && selectedScreen === 'Screen1' && mainScreenName) {
    selectedScreen = mainScreenName;
  }
  const targetOpts = { ...opts, screen: selectedScreen };
  const { scmPath } = resolveTarget(target, targetOpts);
  const bkyPath = opts.bky
    ? path.resolve(opts.bky)
    : scmPath.replace(/\.scm$/i, '.bky');
  if (!fs.existsSync(bkyPath)) {
    throw new Error(`Blocks file not found: ${bkyPath}. Pass --bky <path>.`);
  }
  const screenName = path.basename(scmPath, path.extname(scmPath));
  let packageName;
  if (opts.packageName) {
    packageName = opts.packageName;
  } else if (previewProps.main) {
    packageName =
      mainScreenName === screenName
        ? previewProps.main
        : `${packagePrefix}.${screenName}`;
  } else {
    packageName = resolvePackageName(scmPath, opts);
  }
  const propertiesFile = findProjectProperties(scmPath);
  const assetsDir = resolveAssetsDir(scmPath, propertiesFile);
  const layout = resolveProjectLayout(propertiesFile);
  let projectId = packageName;
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.name) {
      projectId = props.name;
    }
  }

  const bridge = createPreviewBridge({
    scmPath,
    bkyPath,
    packageName,
    assetsDir,
    projectRoot: layout.projectRoot,
    sourceDir: layout.sourceDir,
    screen: screenName,
    mainScreenName: mainScreenName || screenName,
    packagePrefix: packagePrefix || (packageName.includes('.') ? packageName.slice(0, packageName.lastIndexOf('.')) : packageName),
    projectId,
    runtime: opts.runtime,
    verbose: opts.verbose,
    port: opts.port,
    lan: opts.lan,
    sessionCode: opts.sessionCode,
    usb: opts.usb ? { device: opts.device, adbPath: opts.adb } : null,
    companionUrl: opts.companionUrl,
    watch: opts.watch,
    push: opts.push,
    log: (message) => console.log(`[preview] ${message}`),
  });

  try {
    await bridge.start();
  } catch (err) {
    if (opts.usb) {
      // setupUsb failures include manual instructions; stop() is safe to call twice.
      await bridge.stop().catch(() => {});
    }
    throw err;
  }

  console.log(`Preview bridge listening on ${bridge.url}`);
  if (bridge.lan) {
    const addresses = lanAddresses();
    if (addresses.length > 0) {
      console.log(`  LAN URL: http://${addresses[0]}:${bridge.port}`);
      console.log(
        `  Companion rendezvous: ${addresses[0]}:${bridge.port} (enable "Use Legacy Connection")`
      );
    } else {
      console.log('  No non-loopback IPv4 address found; LAN clients may be unreachable.');
    }
    console.log(`  Session code: ${bridge.sessionCode}`);
    console.log(
      `  Companion: enter code ${bridge.sessionCode} or scan QR payload ` +
        `${addresses[0] || '<host-ip>'}:${bridge.port};${bridge.sessionCode}`
    );
  } else if (!bridge.usb) {
    printUsbManualSteps(bridge.port);
  } else if (bridge.usb) {
    console.log(
      `  USB device ${bridge.usb.serial}: reverse tcp:${bridge.usb.bridgePort}, forward tcp:8001, Companion direct mode launched`
    );
  }
  console.log(`  YAIL:  ${bridge.url}/preview/yail (revision ${bridge.state.revision})`);
  console.log(`  State: ${bridge.url}/preview/state`);
  console.log(
    `  Screen: ${bridge.screen}` +
      (bridge.state.screens && bridge.state.screens.length > 1
        ? ` (available: ${bridge.state.screens.join(', ')})`
        : '')
  );
  if (bridge.companion) {
    console.log(
      `  Companion target: ${bridge.companion.url} ` +
        `(${bridge.companion.connected ? 'connected' : 'waiting to connect'})`
    );
  }
  console.log('Press Ctrl+C to stop.');

  await new Promise((resolve) => {
    const done = () => {
      process.off('SIGINT', done);
      process.off('SIGTERM', done);
      resolve();
    };
    process.on('SIGINT', done);
    process.on('SIGTERM', done);
  });
  await bridge.stop();
  console.log('Preview bridge stopped.');
  return 0;
}

module.exports = {
  main,
  usage,
  parseArgs,
  resolveTarget,
  resolvePackageName,
  resolveAssetsDir,
  findProjectProperties,
  readJavaProperties,
};

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error('ai2cli: ' + (err && err.message ? err.message : String(err)));
      process.exitCode = 1;
    });
}
