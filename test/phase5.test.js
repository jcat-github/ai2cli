'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseScm } = require('../src/scm');
const { readJavaProperties } = require('../src/properties');
const { runDoctor } = require('../src/inspect');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const VENDOR = path.join(ROOT, 'vendor', 'appinventor');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    cwd: options.cwd || ROOT,
    env: options.env || process.env,
  });
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function compatibleYaVersion() {
  // Hosted ai2.appinventor.mit.edu is at YaVersion 239; generated projects
  // target it by default to avoid the "saved with a newer version" warning.
  return '239';
}

test('init creates a metadata-accurate project and full Phase 5 round-trip works', () => {
  const tmp = tempDir('ai2cli-phase5-init-');
  const project = path.join(tmp, 'my-app');

  const init = runCli(['init', project, '--name', 'MyApp']);
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /Initialized MyApp/);
  assert.match(init.stdout, /package: com\.example\.myapp/);
  assert.match(init.stdout, /Validation OK/);

  const propertiesPath = path.join(project, 'youngandroidproject', 'project.properties');
  const properties = readJavaProperties(propertiesPath);
  assert.equal(properties.main, 'com.example.myapp.Screen1');
  assert.equal(properties.name, 'MyApp');
  assert.equal(properties.aname, 'MyApp');
  assert.equal(properties.source, '../src');
  assert.equal(properties.assets, '../assets');
  assert.equal(properties.build, '../build');
  assert.equal(properties.sizing, 'Responsive');
  assert.equal(properties.theme, 'Classic');

  const components = JSON.parse(
    fs.readFileSync(path.join(VENDOR, 'simple_components.json'), 'utf8')
  );
  const form = components.find((component) => component.name === 'Form');
  assert.ok(form, 'vendored Form descriptor must exist');

  const screenPath = path.join(
    project,
    'src',
    'com',
    'example',
    'myapp',
    'Screen1.scm'
  );
  const parsed = parseScm(fs.readFileSync(screenPath, 'utf8'));
  assert.equal(parsed.formName, 'Screen1');
  assert.equal(parsed.formObject.Properties.Theme, 'Classic');
  assert.equal(String(parsed.formObject.YaVersion), compatibleYaVersion());
  assert.equal(String(parsed.formObject.Properties.$Version), String(form.version));
  assert.ok(parsed.formObject.Properties.Uuid);
  assert.deepEqual(parsed.formObject.Properties.$Components, []);

  const bkyPath = path.join(project, 'src', 'com', 'example', 'myapp', 'Screen1.bky');
  assert.match(
    fs.readFileSync(bkyPath, 'utf8'),
    /<xml xmlns="https:\/\/developers\.google\.com\/blockly\/xml"><\/xml>/
  );
  assert.ok(fs.statSync(path.join(project, 'assets')).isDirectory());

  const addScreen = runCli(['add-screen', 'SettingsScreen', '--root', project]);
  assert.equal(addScreen.status, 0, addScreen.stderr);
  assert.match(addScreen.stdout, /Added screen SettingsScreen/);
  assert.match(addScreen.stdout, /Validation OK/);
  const settingsPath = path.join(
    project,
    'src',
    'com',
    'example',
    'myapp',
    'SettingsScreen.scm'
  );
  const settings = parseScm(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(settings.formName, 'SettingsScreen');
  assert.equal(settings.formObject.Properties.Theme, 'Classic');
  assert.equal(String(settings.formObject.YaVersion), compatibleYaVersion());
  assert.equal(String(settings.formObject.Properties.$Version), String(form.version));
  assert.notEqual(
    String(settings.formObject.Properties.Uuid),
    String(parsed.formObject.Properties.Uuid)
  );
  assert.ok(fs.existsSync(settingsPath.replace(/\.scm$/, '.bky')));

  const sourceAsset = path.join(tmp, 'hello.txt');
  fs.writeFileSync(sourceAsset, 'hello asset\n');
  const addAsset = runCli([
    'add-asset',
    sourceAsset,
    '--root',
    project,
    '--name',
    'greeting.txt',
  ]);
  assert.equal(addAsset.status, 0, addAsset.stderr);
  assert.match(addAsset.stdout, /Added asset greeting\.txt/);
  assert.equal(
    fs.readFileSync(path.join(project, 'assets', 'greeting.txt'), 'utf8'),
    'hello asset\n'
  );

  const tree = runCli(['tree', project]);
  assert.equal(tree.status, 0, tree.stderr);
  assert.match(tree.stdout, /Screen1 \(Form\).*Title="Screen1"/);
  assert.match(tree.stdout, /SettingsScreen \(Form\)/);
  assert.match(tree.stdout, /Blocks/);

  const inspectAlias = runCli(['inspect', project]);
  assert.equal(inspectAlias.status, 0, inspectAlias.stderr);
  assert.equal(inspectAlias.stdout, tree.stdout);

  const validate = runCli(['validate', project]);
  assert.equal(validate.status, 0, validate.stderr);
  assert.match(validate.stdout, /Validation OK/);

  const yail = runCli(['generate-yail', project]);
  assert.equal(yail.status, 0, yail.stderr);
  assert.ok(fs.existsSync(screenPath.replace(/\.scm$/, '.yail')));

  const yailSettings = runCli(['generate-yail', 'SettingsScreen', '--root', project]);
  assert.equal(yailSettings.status, 0, yailSettings.stderr);
  assert.ok(fs.existsSync(settingsPath.replace(/\.scm$/, '.yail')));
});

test('init and add-screen support explicit YaVersion overrides within vendored metadata', () => {
  const tmp = tempDir('ai2cli-phase5-yaversion-');
  const project = path.join(tmp, 'future-app');
  const init = runCli([
    'init',
    project,
    '--name',
    'FutureApp',
    '--ya-version',
    '240',
  ]);
  assert.equal(init.status, 0, init.stderr + init.stdout);
  const mainPath = path.join(project, 'src', 'com', 'example', 'futureapp', 'Screen1.scm');
  assert.equal(
    String(parseScm(fs.readFileSync(mainPath, 'utf8')).formObject.YaVersion),
    '240'
  );

  const add = runCli([
    'add-screen',
    'SettingsScreen',
    '--root',
    project,
    '--ya-version',
    '240',
  ]);
  assert.equal(add.status, 0, add.stderr + add.stdout);
  const settingsPath = path.join(
    project,
    'src',
    'com',
    'example',
    'futureapp',
    'SettingsScreen.scm'
  );
  assert.equal(
    String(parseScm(fs.readFileSync(settingsPath, 'utf8')).formObject.YaVersion),
    '240'
  );

  const tooNew = runCli([
    'init',
    path.join(tmp, 'too-new'),
    '--name',
    'TooNew',
    '--ya-version',
    '241',
  ]);
  assert.notEqual(tooNew.status, 0);
  assert.match(tooNew.stderr, /Unsupported YaVersion 241/);
});

test('init refuses non-empty targets and invalid app or package identifiers', () => {
  const tmp = tempDir('ai2cli-phase5-init-refuse-');
  const nonEmpty = path.join(tmp, 'non-empty');
  fs.mkdirSync(nonEmpty, { recursive: true });
  fs.writeFileSync(path.join(nonEmpty, 'existing.txt'), 'keep me');
  const nonEmptyResult = runCli(['init', nonEmpty, '--name', 'MyApp']);
  assert.notEqual(nonEmptyResult.status, 0);
  assert.match(nonEmptyResult.stderr, /not empty|non-empty/i);
  assert.equal(fs.readFileSync(path.join(nonEmpty, 'existing.txt'), 'utf8'), 'keep me');

  const badName = runCli(['init', path.join(tmp, 'bad-name'), '--name', 'Bad/Name']);
  assert.notEqual(badName.status, 0);
  assert.match(badName.stderr, /name|AppName/i);
  assert.ok(!fs.existsSync(path.join(tmp, 'bad-name')));

  const digitName = runCli(['init', path.join(tmp, 'digit-name'), '--name', '123App']);
  assert.notEqual(digitName.status, 0);
  assert.match(digitName.stderr, /name|AppName/i);

  const badPackage = runCli([
    'init',
    path.join(tmp, 'bad-package'),
    '--name',
    'MyApp',
    '--package',
    'com.example.',
  ]);
  assert.notEqual(badPackage.status, 0);
  assert.match(badPackage.stderr, /package/i);

  const keywordPackage = runCli([
    'init',
    path.join(tmp, 'keyword-package'),
    '--name',
    'MyApp',
    '--package',
    'com.class.app',
  ]);
  assert.notEqual(keywordPackage.status, 0);
  assert.match(keywordPackage.stderr, /package/i);
});

test('add-screen uses the project theme instead of a hardcoded screen default', () => {
  const tmp = tempDir('ai2cli-phase5-theme-');
  const project = path.join(tmp, 'themed-app');
  const init = runCli(['init', project, '--name', 'ThemedApp']);
  assert.equal(init.status, 0, init.stderr);

  const propertiesPath = path.join(project, 'youngandroidproject', 'project.properties');
  fs.writeFileSync(
    propertiesPath,
    fs.readFileSync(propertiesPath, 'utf8').replace(/^theme=Classic$/m, 'theme=AppTheme'),
    'utf8'
  );
  const mainScmPath = path.join(
    project,
    'src',
    'com',
    'example',
    'themedapp',
    'Screen1.scm'
  );
  fs.writeFileSync(
    mainScmPath,
    fs.readFileSync(mainScmPath, 'utf8').replace('"Theme":"Classic"', '"Theme":"AppTheme"'),
    'utf8'
  );

  const addScreen = runCli(['add-screen', 'SettingsScreen', '--root', project]);
  assert.equal(addScreen.status, 0, addScreen.stderr);
  const settingsPath = path.join(
    project,
    'src',
    'com',
    'example',
    'themedapp',
    'SettingsScreen.scm'
  );
  const settings = parseScm(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(settings.formObject.Properties.Theme, 'AppTheme');
});

test('add-screen validates screen names and refuses duplicate screens', () => {
  const tmp = tempDir('ai2cli-phase5-screen-');
  const project = path.join(tmp, 'app');
  const init = runCli(['init', project, '--name', 'ScreenTest']);
  assert.equal(init.status, 0, init.stderr);

  const invalid = runCli(['add-screen', 'Bad-Screen', '--root', project]);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /screen name/i);

  const traversal = runCli(['add-screen', '../Evil', '--root', project]);
  assert.notEqual(traversal.status, 0);
  assert.match(traversal.stderr, /screen name/i);

  const added = runCli(['add-screen', 'SettingsScreen', '--root', project]);
  assert.equal(added.status, 0, added.stderr);

  const duplicate = runCli(['add-screen', 'SettingsScreen', '--root', project]);
  assert.notEqual(duplicate.status, 0);
  assert.match(duplicate.stderr, /already exists/i);
});

test('add-screen refuses a symlinked package directory outside the project', (t) => {
  const tmp = tempDir('ai2cli-phase5-symlink-');
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const project = path.join(tmp, 'app');
  const init = runCli(['init', project, '--name', 'SymlinkTest']);
  assert.equal(init.status, 0, init.stderr);

  const outside = path.join(tmp, 'outside');
  fs.mkdirSync(outside, { recursive: true });
  const sourceDir = path.join(project, 'src');
  fs.rmSync(path.join(sourceDir, 'com'), { recursive: true, force: true });
  fs.symlinkSync(outside, path.join(sourceDir, 'com'), 'dir');

  const added = runCli(['add-screen', 'SettingsScreen', '--root', project]);
  assert.notEqual(added.status, 0);
  assert.match(added.stderr, /outside source directory/i);
  assert.equal(fs.existsSync(path.join(outside, 'example')), false);
});

test('add-asset copies safe assets and rejects missing or unsafe targets', () => {
  const tmp = tempDir('ai2cli-phase5-asset-');
  const project = path.join(tmp, 'app');
  const init = runCli(['init', project, '--name', 'AssetTest']);
  assert.equal(init.status, 0, init.stderr);

  const source = path.join(tmp, 'source.txt');
  fs.writeFileSync(source, 'asset body\n');
  const missing = runCli([
    'add-asset',
    path.join(tmp, 'missing.txt'),
    '--root',
    project,
  ]);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /not found|does not exist/i);

  for (const name of ['../evil.txt', 'sub/dir.txt', 'bad name.txt', '..', '.hidden']) {
    const result = runCli(['add-asset', source, '--root', project, '--name', name]);
    assert.notEqual(result.status, 0, `expected rejection for asset name ${JSON.stringify(name)}`);
    assert.match(result.stderr, /asset|name|safe/i);
  }
  assert.ok(!fs.existsSync(path.join(tmp, 'evil.txt')));
  assert.ok(!fs.existsSync(path.join(project, 'evil.txt')));

  const defaultName = runCli(['add-asset', source, '--root', project]);
  assert.equal(defaultName.status, 0, defaultName.stderr);
  assert.equal(
    fs.readFileSync(path.join(project, 'assets', 'source.txt'), 'utf8'),
    'asset body\n'
  );

  const renamed = runCli([
    'add-asset',
    source,
    '--root',
    project,
    '--name',
    'renamed_asset.txt',
  ]);
  assert.equal(renamed.status, 0, renamed.stderr);
  assert.ok(fs.existsSync(path.join(project, 'assets', 'renamed_asset.txt')));
});

test('tree summarizes component hierarchy and top-level blocks; .scm target works', () => {
  const tmp = tempDir('ai2cli-phase5-tree-');
  const sample = path.join(tmp, 'sample');
  fs.cpSync(path.join(ROOT, 'examples', 'sample-project'), sample, { recursive: true });

  const tree = runCli(['tree', sample]);
  assert.equal(tree.status, 0, tree.stderr);
  assert.match(tree.stdout, /Project: clock \(com\.example\.clock\.Screen1\)/);
  assert.match(tree.stdout, /Screen1 \(Form\).*Title="ClockTest"/);
  assert.match(tree.stdout, /HorizontalArrangement1 \(HorizontalArrangement\)/);
  assert.match(tree.stdout, /Label1 \(Label\).*Text="What time is it\?"/);
  assert.match(tree.stdout, /Button1 \(Button\).*Text="Press Me"/);
  assert.match(tree.stdout, /event Button1\.Click/);

  const scmPath = path.join(sample, 'src', 'com', 'example', 'clock', 'Screen1.scm');
  const scmTree = runCli(['tree', scmPath]);
  assert.equal(scmTree.status, 0, scmTree.stderr);
  assert.match(scmTree.stdout, /Screen1 \(Form\).*Title="ClockTest"/);
  assert.match(scmTree.stdout, /event Button1\.Click/);

  const blockProject = path.join(tmp, 'blocks');
  fs.mkdirSync(path.join(blockProject, 'youngandroidproject'), { recursive: true });
  fs.mkdirSync(path.join(blockProject, 'src', 'com', 'example', 'blocks'), { recursive: true });
  fs.writeFileSync(
    path.join(blockProject, 'youngandroidproject', 'project.properties'),
    [
      'main=com.example.blocks.Screen1',
      'name=Blocks',
      'source=../src',
      'assets=../assets',
      'build=../build',
      '',
    ].join('\n')
  );
  fs.cpSync(
    path.join(ROOT, 'test', 'fixtures', 'upstream', 'factorial', 'Screen1.scm'),
    path.join(blockProject, 'src', 'com', 'example', 'blocks', 'Screen1.scm')
  );
  fs.cpSync(
    path.join(ROOT, 'test', 'fixtures', 'upstream', 'factorial', 'Screen1.bky'),
    path.join(blockProject, 'src', 'com', 'example', 'blocks', 'Screen1.bky')
  );
  const blockTree = runCli(['tree', blockProject]);
  assert.equal(blockTree.status, 0, blockTree.stderr);
  assert.match(blockTree.stdout, /event Button1\.Click/);
  assert.match(blockTree.stdout, /procedure factorial/);

  const globalProject = path.join(tmp, 'globals');
  fs.mkdirSync(path.join(globalProject, 'youngandroidproject'), { recursive: true });
  fs.mkdirSync(path.join(globalProject, 'src', 'com', 'example', 'globals'), { recursive: true });
  fs.writeFileSync(
    path.join(globalProject, 'youngandroidproject', 'project.properties'),
    [
      'main=com.example.globals.Screen1',
      'name=Globals',
      'source=../src',
      'assets=../assets',
      'build=../build',
      '',
    ].join('\n')
  );
  fs.cpSync(
    path.join(ROOT, 'test', 'fixtures', 'upstream', 'globalLocalVars', 'Screen1.scm'),
    path.join(globalProject, 'src', 'com', 'example', 'globals', 'Screen1.scm')
  );
  fs.cpSync(
    path.join(ROOT, 'test', 'fixtures', 'upstream', 'globalLocalVars', 'Screen1.bky'),
    path.join(globalProject, 'src', 'com', 'example', 'globals', 'Screen1.bky')
  );
  const globalTree = runCli(['tree', globalProject]);
  assert.equal(globalTree.status, 0, globalTree.stderr);
  assert.match(globalTree.stdout, /global counter/);
  assert.match(globalTree.stdout, /event Button1\.Click/);
});

test('tree projection flags support summary, screen, depth, no-props, and json', () => {
  const tmp = tempDir('ai2cli-phase5-tree-flags-');
  const sample = path.join(tmp, 'sample');
  fs.cpSync(path.join(ROOT, 'examples', 'sample-project'), sample, { recursive: true });

  const summary = runCli(['tree', sample, '--summary']);
  assert.equal(summary.status, 0, summary.stderr);
  assert.equal(
    summary.stdout.trim(),
    'Screen1: components=6 events=Click(Button1) procedures='
  );
  assert.match(summary.stdout, /^Screen1: components=6 events=Click\(Button1\) procedures=$/m);

  const factorial = path.join(
    ROOT,
    'test',
    'fixtures',
    'upstream',
    'factorial',
    'Screen1.scm'
  );
  const summaryWithProcedure = runCli(['tree', factorial, '--summary']);
  assert.equal(summaryWithProcedure.status, 0, summaryWithProcedure.stderr);
  assert.equal(
    summaryWithProcedure.stdout.trim(),
    'Screen1: components=4 events=Click(Button1) procedures=factorial'
  );

  const projected = runCli([
    'tree',
    sample,
    '--screen',
    'Screen1',
    '--depth',
    '1',
    '--no-props',
  ]);
  assert.equal(projected.status, 0, projected.stderr);
  assert.match(projected.stdout, /Screen1 \(Form\)/);
  assert.match(projected.stdout, /HorizontalArrangement1/);
  assert.match(projected.stdout, /Clock1/);
  assert.doesNotMatch(projected.stdout, /Button1 \(Button\)/);
  assert.doesNotMatch(projected.stdout, /Title="ClockTest"/);

  const missing = runCli(['tree', sample, '--screen', 'NoSuchScreen']);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Screen NoSuchScreen not found/);

  const jsonResult = runCli(['tree', sample, '--json']);
  assert.equal(jsonResult.status, 0, jsonResult.stderr);
  const data = JSON.parse(jsonResult.stdout);
  assert.equal(data.project.name, 'clock');
  assert.equal(data.screens.length, 1);
  assert.equal(data.screens[0].name, 'Screen1');
  assert.equal(data.screens[0].componentCount, 6);
  assert.equal(data.screens[0].components.name, 'Screen1');
  assert.equal(data.screens[0].components.children.length, 3);
  assert.equal(data.screens[0].blocks.topLevelCount, 1);
  assert.deepEqual(data.screens[0].blocks.events, ['Button1.Click']);

  const jsonSummary = runCli(['tree', sample, '--summary', '--json']);
  assert.equal(jsonSummary.status, 0, jsonSummary.stderr);
  const summaryData = JSON.parse(jsonSummary.stdout);
  assert.equal(summaryData.screens[0].componentCount, 6);
  assert.deepEqual(summaryData.screens[0].events, ['Button1.Click']);
  assert.deepEqual(summaryData.screens[0].procedures, []);

  const jsonDepth = runCli([
    'tree',
    sample,
    '--depth',
    '0',
    '--no-props',
    '--json',
  ]);
  assert.equal(jsonDepth.status, 0, jsonDepth.stderr);
  const depthData = JSON.parse(jsonDepth.stdout);
  assert.equal(depthData.screens[0].components.name, 'Screen1');
  assert.equal('properties' in depthData.screens[0].components, false);
  assert.equal('children' in depthData.screens[0].components, false);
});

test('doctor reports core readiness and fake or missing optional tools', () => {
  const tmp = tempDir('ai2cli-phase5-doctor-');
  const fakeAdb = path.join(tmp, 'fake-adb');
  fs.writeFileSync(
    fakeAdb,
    [
      '#!/bin/sh',
      'if [ "$1" = "version" ]; then',
      '  echo "Android Debug Bridge version 1.0.41"',
      '  exit 0',
      'fi',
      'if [ "$1" = "devices" ]; then',
      '  printf "List of devices attached\\nFAKE123\\tdevice\\n"',
      '  exit 0',
      'fi',
      'if [ "$1" = "-s" ] && [ "$3" = "shell" ]; then',
      '  echo "    versionName=2.81"',
      '  exit 0',
      'fi',
      'exit 0',
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  const fakeToolchain = path.join(tmp, 'toolchain');
  fs.mkdirSync(path.join(fakeToolchain, 'run', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(fakeToolchain, 'run', 'lib', 'BuildServer.jar'), 'fake jar');

  const ready = runCli([
    'doctor',
    '--adb',
    fakeAdb,
    '--toolchain',
    fakeToolchain,
  ]);
  assert.equal(ready.status, 0, ready.stderr);
  assert.match(ready.stdout, /\[READY\] Node\.js/);
  assert.match(ready.stdout, /\[READY\].*Blockly/);
  assert.match(ready.stdout, /\[READY\].*simple_components\.json/);
  assert.match(ready.stdout, /\[READY\].*simple_components_build_info\.json/);
  assert.match(ready.stdout, /\[READY\].*YaVersion/);
  assert.match(ready.stdout, /\[READY\] adb/);
  assert.match(ready.stdout, /FAKE123/);
  assert.match(ready.stdout, /\[READY\].*Companion.*2\.81/i);
  assert.match(ready.stdout, /\[READY\].*buildserver/i);
  assert.match(ready.stdout, /Result: OK \(core Node\/vendor checks passed/);

  const missing = runCli([
    'doctor',
    '--adb',
    path.join(tmp, 'no-such-adb'),
    '--toolchain',
    path.join(tmp, 'no-such-toolchain'),
  ]);
  assert.equal(missing.status, 0, missing.stderr);
  assert.match(missing.stdout, /\[MISSING\] adb/);
  assert.match(missing.stdout, /\[MISSING\].*buildserver/i);
  const resultLine = missing.stdout
    .split('\n')
    .find((line) => line.startsWith('Result: '));
  assert.ok(resultLine, 'doctor must print a Result line');
  assert.match(
    resultLine,
    /^Result: OK \(core Node\/vendor checks passed; optional tools missing: /
  );
  assert.match(resultLine, /optional tools missing: .*adb/);
  assert.match(resultLine, /optional tools missing: .*buildserver toolchain/);
  assert.doesNotMatch(resultLine, /optional tools ready/);
});

test('doctor reports FAILED when a core check fails', () => {
  const tmp = tempDir('ai2cli-phase5-doctor-core-');
  const result = runDoctor({
    nodeVersion: 'v16.0.0',
    adbPath: path.join(tmp, 'no-such-adb'),
    javaPath: path.join(tmp, 'no-such-java'),
    antPath: path.join(tmp, 'no-such-ant'),
    toolchainDir: path.join(tmp, 'no-such-toolchain'),
    env: { ...process.env, XDG_CACHE_HOME: path.join(tmp, 'empty-cache') },
  });
  assert.equal(result.ok, false);
  const text = result.lines.join('\n');
  assert.match(text, /\[MISSING\] Node\.js: v16\.0\.0 \(requires Node\.js 18\+\)/);
  assert.match(
    text,
    /Result: FAILED \(core Node\/vendor checks failed; optional tools missing: .*adb/
  );
});
