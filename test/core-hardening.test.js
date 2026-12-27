'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseArgs } = require('../src/cli');
const { initProject } = require('../src/scaffold');
const { setProjectProperties } = require('../src/project-config');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    cwd: options.cwd || ROOT,
  });
}

function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function initTempProject(t, options = {}) {
  const tmp = tempDir(t, 'ai2cli-core-project-');
  const project = path.join(tmp, 'project');
  const result = initProject({
    dir: project,
    name: options.name || 'CoreApp',
    packageName: options.packageName,
  });
  return { tmp, project, ...result };
}

test('generate-yail refuses to overwrite input .scm/.bky and existing non-.yail files', (t) => {
  const { project, screenScmPath, screenBkyPath } = initTempProject(t);
  const scmBefore = fs.readFileSync(screenScmPath, 'utf8');
  const bkyBefore = fs.readFileSync(screenBkyPath, 'utf8');

  for (const target of [screenScmPath, screenBkyPath]) {
    const result = runCli(['generate-yail', project, '--out', target]);
    assert.notEqual(result.status, 0, 'self-overwrite must be rejected');
    assert.match(result.stderr, /Refusing to overwrite an input source file/);
  }

  // A path that resolves through a symlink to the .scm is also a self-overwrite.
  const alias = path.join(path.dirname(screenScmPath), 'Alias.scm');
  fs.symlinkSync(screenScmPath, alias);
  const aliasResult = runCli(['generate-yail', project, '--out', alias]);
  assert.notEqual(aliasResult.status, 0);
  assert.match(aliasResult.stderr, /Refusing to overwrite an input source file/);
  fs.rmSync(alias, { force: true });

  const notes = path.join(path.dirname(screenScmPath), 'notes.txt');
  fs.writeFileSync(notes, 'keep these notes\n', 'utf8');
  const nonYail = runCli(['generate-yail', project, '--out', notes]);
  assert.notEqual(nonYail.status, 0);
  assert.match(nonYail.stderr, /Refusing to overwrite existing non-\.yail file/);
  assert.equal(fs.readFileSync(notes, 'utf8'), 'keep these notes\n');

  assert.equal(fs.readFileSync(screenScmPath, 'utf8'), scmBefore);
  assert.equal(fs.readFileSync(screenBkyPath, 'utf8'), bkyBefore);
  assert.equal(fs.existsSync(screenScmPath.replace(/\.scm$/i, '.yail')), false);
});

test('add-asset refuses silent overwrite, supports --force, and leaves no temp files', (t) => {
  const { tmp, project, assetsDir } = initTempProject(t);
  const source = path.join(tmp, 'source.txt');
  fs.writeFileSync(source, 'version one\n', 'utf8');

  const first = runCli(['add-asset', source, '--root', project, '--name', 'data.txt']);
  assert.equal(first.status, 0, first.stderr);
  const target = path.join(assetsDir, 'data.txt');
  assert.equal(fs.readFileSync(target, 'utf8'), 'version one\n');

  fs.writeFileSync(source, 'version two\n', 'utf8');
  const refused = runCli(['add-asset', source, '--root', project, '--name', 'data.txt']);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Asset already exists/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'version one\n');

  const forced = runCli([
    'add-asset',
    source,
    '--root',
    project,
    '--name',
    'data.txt',
    '--force',
  ]);
  assert.equal(forced.status, 0, forced.stderr);
  assert.equal(fs.readFileSync(target, 'utf8'), 'version two\n');
  assert.deepEqual(fs.readdirSync(assetsDir), ['data.txt']);

  // --force must not overwrite a symlink asset target.
  const outside = path.join(tmp, 'outside.txt');
  fs.writeFileSync(outside, 'outside\n', 'utf8');
  fs.rmSync(target);
  fs.symlinkSync(outside, target);
  const symlinkResult = runCli([
    'add-asset',
    source,
    '--root',
    project,
    '--name',
    'data.txt',
    '--force',
  ]);
  assert.notEqual(symlinkResult.status, 0);
  assert.match(symlinkResult.stderr, /symlink/);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'outside\n');
  assert.deepEqual(fs.readdirSync(assetsDir), ['data.txt']);
});

test('CLI parser supports -- end-of-options, --name=value, and dash-prefixed values', () => {
  const equals = parseArgs(['generate-yail', 'proj', '--out=-x.yail']);
  assert.deepEqual(equals.positional, ['generate-yail', 'proj']);
  assert.equal(equals.opts.out, '-x.yail');

  const separate = parseArgs(['generate-yail', 'proj', '--out', '-x.yail']);
  assert.equal(separate.opts.out, '-x.yail');

  const negative = parseArgs(['init', '--name', '-12']);
  assert.equal(negative.opts.name, '-12');

  const endOfOptions = parseArgs(['validate', '--', '--weird', '-x']);
  assert.deepEqual(endOfOptions.positional, ['validate', '--weird', '-x']);

  const combined = parseArgs(['init', '--name=MyApp', '--package=com.example.app']);
  assert.equal(combined.opts.name, 'MyApp');
  assert.equal(combined.opts.packageName, 'com.example.app');

  assert.throws(() => parseArgs(['--bogus']), /Unknown option: --bogus/);
  assert.throws(() => parseArgs(['--out']), /requires a value/);
  assert.throws(() => parseArgs(['--json=1']), /does not take a value/);
  assert.throws(() => parseArgs(['tree', '--depth', '-1']), /Invalid --depth value: -1/);
});

test('CLI accepts --out=-x.yail and target arguments after --', (t) => {
  const { project } = initTempProject(t);
  const cwd = tempDir(t, 'ai2cli-core-cwd-');

  const generated = runCli(['generate-yail', project, '--out=-x.yail'], { cwd });
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
  assert.equal(fs.existsSync(path.join(cwd, '-x.yail')), true);

  const validated = runCli(['validate', '--', project], { cwd });
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
});

test('setProjectProperties rejects control characters and compile fails before mutating files', (t) => {
  const dir = tempDir(t, 'ai2cli-core-props-');
  const propertiesPath = path.join(dir, 'project.properties');
  fs.writeFileSync(propertiesPath, 'name=Safe\n', 'utf8');

  assert.throws(
    () => setProjectProperties(propertiesPath, { name: 'Bad\nmain=evil' }),
    /control characters/
  );
  assert.throws(
    () => setProjectProperties(propertiesPath, { name: 'Bad\rX' }),
    /control characters/
  );
  assert.throws(
    () => setProjectProperties(propertiesPath, { name: 'Bad\0X' }),
    /control characters/
  );
  assert.throws(
    () => setProjectProperties(propertiesPath, { 'bad\nkey': 'value' }),
    /Invalid project\.properties key/
  );
  assert.equal(fs.readFileSync(propertiesPath, 'utf8'), 'name=Safe\n');

  const updated = setProjectProperties(propertiesPath, { name: 'Good App' });
  assert.equal(updated.changed, true);
  assert.equal(fs.readFileSync(propertiesPath, 'utf8'), 'name=Good App\n');
  assert.deepEqual(fs.readdirSync(dir), ['project.properties']);

  const { project, screenScmPath, screenBkyPath } = initTempProject(t);
  const screenDir = path.dirname(screenScmPath);
  const propsPath = path.join(project, 'youngandroidproject', 'project.properties');
  const propsBefore = fs.readFileSync(propsPath, 'utf8');
  const scmBefore = fs.readFileSync(screenScmPath, 'utf8');
  const bkyBefore = fs.readFileSync(screenBkyPath, 'utf8');
  fs.writeFileSync(
    path.join(screenDir, 'Screen1.ai2'),
    'screen Screen1(AppName: "Bad\\nmain=evil") { Label(Name: "L", Text: "hi") }\n',
    'utf8'
  );

  const compiled = runCli(['compile', project]);
  assert.notEqual(compiled.status, 0);
  assert.match(compiled.stderr, /control characters/);
  assert.equal(fs.readFileSync(propsPath, 'utf8'), propsBefore);
  assert.equal(fs.readFileSync(screenScmPath, 'utf8'), scmBefore);
  assert.equal(fs.readFileSync(screenBkyPath, 'utf8'), bkyBefore);
});

test('project validate/lint compile .ai2 in memory and fail on invalid .ai2 despite stale siblings', (t) => {
  const { project, screenScmPath, screenBkyPath } = initTempProject(t);
  const screenDir = path.dirname(screenScmPath);
  const scmBefore = fs.readFileSync(screenScmPath, 'utf8');
  const bkyBefore = fs.readFileSync(screenBkyPath, 'utf8');
  fs.writeFileSync(path.join(screenDir, 'Screen1.ai2'), 'screen Screen1( {\n', 'utf8');

  for (const command of ['validate', 'lint']) {
    const result = runCli([command, project]);
    assert.notEqual(result.status, 0, `${command} must fail on invalid .ai2`);
    const output = result.stdout + result.stderr;
    assert.match(output, /Screen1\.ai2/);
    assert.doesNotMatch(output, /Validation OK|Lint OK/);
  }

  const validateJson = runCli(['validate', project, '--json']);
  const validated = JSON.parse(validateJson.stdout);
  assert.equal(validated.ok, false);
  assert.ok(validated.errors.some((entry) => /Screen1\.ai2/.test(entry)));

  const lintJson = runCli(['lint', project, '--json']);
  const linted = JSON.parse(lintJson.stdout);
  assert.equal(linted.ok, false);
  assert.ok(linted.errors.some((entry) => /Screen1\.ai2/.test(entry)));

  assert.equal(fs.readFileSync(screenScmPath, 'utf8'), scmBefore);
  assert.equal(fs.readFileSync(screenBkyPath, 'utf8'), bkyBefore);
  assert.equal(fs.existsSync(screenScmPath.replace(/\.scm$/i, '.yail')), false);
});

test('.ai2-only projects validate/lint without writing siblings and label diagnostics with .ai2', (t) => {
  const { project, screenScmPath, screenBkyPath } = initTempProject(t);
  const screenDir = path.dirname(screenScmPath);
  const propsPath = path.join(project, 'youngandroidproject', 'project.properties');
  const propsBefore = fs.readFileSync(propsPath, 'utf8');
  fs.rmSync(screenScmPath);
  fs.rmSync(screenBkyPath);
  const ai2Path = path.join(screenDir, 'Screen1.ai2');
  fs.writeFileSync(
    ai2Path,
    'screen Screen1(Title: "Source") { Label(Name: "L", Text: "Hi") }\nvar unused = 1\n',
    'utf8'
  );

  const validated = runCli(['validate', project]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  assert.match(validated.stdout, /Validation OK/);

  const validateJson = runCli(['validate', project, '--json']);
  const validateData = JSON.parse(validateJson.stdout);
  assert.ok(validateData.warnings.length > 0);
  for (const warning of validateData.warnings) {
    assert.match(warning, /Screen1\.ai2/);
    assert.doesNotMatch(warning, /\.(scm|bky)\b/);
  }
  const validateQuiet = runCli(['validate', project, '--quiet']);
  assert.equal(validateQuiet.status, 0, validateQuiet.stderr);
  assert.match(validateQuiet.stdout, /Screen1\.ai2/);
  assert.doesNotMatch(validateQuiet.stdout, /Screen1\.(scm|bky)/);

  const lintJson = runCli(['lint', project, '--json']);
  assert.equal(lintJson.status, 0, lintJson.stderr + lintJson.stdout);
  const lintData = JSON.parse(lintJson.stdout);
  assert.ok(lintData.warnings.length > 0);
  for (const warning of lintData.warnings) {
    assert.match(warning.file, /Screen1\.ai2$/);
    assert.doesNotMatch(warning.file, /\.(scm|bky)$/);
  }
  const lintQuiet = runCli(['lint', project, '--quiet']);
  assert.equal(lintQuiet.status, 0, lintQuiet.stderr);
  assert.match(lintQuiet.stdout, /Screen1\.ai2/);
  assert.doesNotMatch(lintQuiet.stdout, /Screen1\.(scm|bky)/);

  const directLint = runCli(['lint', ai2Path, '--json']);
  assert.equal(directLint.status, 0, directLint.stderr + directLint.stdout);
  const directData = JSON.parse(directLint.stdout);
  for (const warning of directData.warnings) {
    assert.match(warning.file, /Screen1\.ai2$/);
  }

  assert.equal(fs.readFileSync(propsPath, 'utf8'), propsBefore);
  assert.deepEqual(fs.readdirSync(screenDir), ['Screen1.ai2']);

  // Stale generated siblings with broken content must not override .ai2.
  fs.writeFileSync(screenScmPath, '#| not json', 'utf8');
  fs.writeFileSync(screenBkyPath, '<xml><broken>', 'utf8');
  const withStale = runCli(['validate', project]);
  assert.equal(withStale.status, 0, withStale.stderr + withStale.stdout);
  const lintStale = runCli(['lint', project]);
  assert.equal(lintStale.status, 0, lintStale.stderr + lintStale.stdout);
});

test('read-only commands and generate-yail follow symlinked project and .scm targets', (t) => {
  const { tmp, project, screenScmPath } = initTempProject(t);
  const projectLink = path.join(tmp, 'project-link');
  fs.symlinkSync(project, projectLink, 'dir');

  for (const command of ['validate', 'lint']) {
    const result = runCli([command, projectLink]);
    assert.equal(result.status, 0, result.stderr + result.stdout);
  }
  const tree = runCli(['tree', projectLink]);
  assert.equal(tree.status, 0, tree.stderr + tree.stdout);
  assert.match(tree.stdout, /Screen1/);

  const generated = runCli(['generate-yail', projectLink]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
  const realYail = screenScmPath.replace(/\.scm$/i, '.yail');
  assert.equal(fs.existsSync(realYail), true);
  fs.rmSync(realYail, { force: true });

  const linkDir = tempDir(t, 'ai2cli-core-scm-link-');
  const scmLink = path.join(linkDir, 'Screen1.scm');
  fs.symlinkSync(screenScmPath, scmLink);
  for (const command of ['validate', 'lint']) {
    const result = runCli([command, scmLink]);
    assert.equal(result.status, 0, result.stderr + result.stdout);
  }
  const treeScm = runCli(['tree', scmLink]);
  assert.equal(treeScm.status, 0, treeScm.stderr + treeScm.stdout);
  assert.match(treeScm.stdout, /Screen1/);
  const generatedScm = runCli(['generate-yail', scmLink]);
  assert.equal(generatedScm.status, 0, generatedScm.stderr + generatedScm.stdout);
  assert.equal(fs.existsSync(realYail), true);
  assert.deepEqual(fs.readdirSync(linkDir), ['Screen1.scm']);
});

test('symlinked sibling .bky is followed for direct targets but rejected in project scans', (t) => {
  const { tmp, project, screenScmPath, screenBkyPath } = initTempProject(t);
  const realBky = path.join(tmp, 'real-Screen1.bky');
  fs.renameSync(screenBkyPath, realBky);
  fs.symlinkSync(realBky, screenBkyPath);

  for (const command of ['validate', 'lint']) {
    const result = runCli([command, screenScmPath]);
    assert.equal(result.status, 0, result.stderr + result.stdout);
  }
  const tree = runCli(['tree', screenScmPath]);
  assert.equal(tree.status, 0, tree.stderr + tree.stdout);
  assert.match(tree.stdout, /Screen1/);
  const generated = runCli(['generate-yail', screenScmPath]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);

  for (const command of ['validate', 'lint', 'tree']) {
    const result = runCli([command, project]);
    assert.notEqual(result.status, 0, `${command} must reject a symlinked .bky`);
    assert.match(result.stdout + result.stderr, /symlinks are not allowed/);
  }
});

test('deeply nested Java package paths resolve without walk-depth limits', (t) => {
  const packageName = 'com.example.a.b.c.d.e.f.g.h.i.j.k';
  const tmp = tempDir(t, 'ai2cli-core-deep-');
  const project = path.join(tmp, 'deep');

  const init = runCli([
    'init',
    project,
    '--name',
    'DeepApp',
    '--package',
    packageName,
  ]);
  assert.equal(init.status, 0, init.stderr + init.stdout);
  assert.match(init.stdout, /Validation OK/);

  const validate = runCli(['validate', project]);
  assert.equal(validate.status, 0, validate.stderr + validate.stdout);
  const lint = runCli(['lint', project]);
  assert.equal(lint.status, 0, lint.stderr + lint.stdout);
  const tree = runCli(['tree', project]);
  assert.equal(tree.status, 0, tree.stderr + tree.stdout);
  assert.match(tree.stdout, /Screen1/);

  const generated = runCli(['generate-yail', project]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
  const screenDir = path.join(project, 'src', ...packageName.split('.'));
  const scmPath = path.join(screenDir, 'Screen1.scm');
  assert.equal(fs.existsSync(scmPath.replace(/\.scm$/i, '.yail')), true);

  const directValidate = runCli(['validate', scmPath]);
  assert.equal(directValidate.status, 0, directValidate.stderr + directValidate.stdout);
  const directLint = runCli(['lint', scmPath]);
  assert.equal(directLint.status, 0, directLint.stderr + directLint.stdout);
  const directGenerated = runCli([
    'generate-yail',
    scmPath,
    '--out',
    path.join(tmp, 'direct.yail'),
  ]);
  assert.equal(directGenerated.status, 0, directGenerated.stderr + directGenerated.stdout);
  assert.equal(fs.existsSync(path.join(tmp, 'direct.yail')), true);
});
