'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');

const { parseArgs } = require('../src/cli');
const { buildProject, buildMainArgs, buildJavaCommand } = require('../src/build');
const { validateToolchainDir, toolchainFingerprint } = require('../src/toolchain');
const { exportAia } = require('../src/archive');
const { createZip, readZip } = require('../src/zip');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    cwd: options.cwd,
    env: options.env || process.env,
  });
}

function makeTemp(prefix = 'ai2cli-build-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function copySample(tmp) {
  const project = path.join(tmp, 'sample-project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  return project;
}

function makeFakeToolchain(root) {
  const libDir = path.join(root, 'run', 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(path.join(libDir, 'BuildServer.jar'), 'fake-buildserver-jar');
  return root;
}

function makeFakeJava(root) {
  const binDir = path.join(root, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const stubPath = path.join(binDir, 'fake-java.js');
  const javaPath = path.join(binDir, 'java');
  const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
  fs.writeFileSync(
    stubPath,
    [
      "'use strict';",
      "const fs = require('fs');",
      "const path = require('path');",
      'const args = process.argv.slice(2);',
      'const value = (flag) => args[args.indexOf(flag) + 1];',
      "const outputDir = value('--outputDir');",
      "const ext = value('--ext');",
      "const inputZipFile = value('--inputZipFile');",
      "if (!outputDir || !ext || !inputZipFile || !fs.existsSync(inputZipFile)) {",
      "  console.error('fake java: missing buildserver arguments');",
      '  process.exit(2);',
      '}',
      'fs.mkdirSync(outputDir, { recursive: true });',
      "fs.writeFileSync(path.join(outputDir, `fake.${ext}`), 'FAKE-DEFAULT-TARGET-ARTIFACT');",
      '',
    ].join('\n')
  );
  fs.writeFileSync(
    javaPath,
    ['#!/bin/sh', `exec ${quote(process.execPath)} ${quote(stubPath)} "$@"`, ''].join('\n')
  );
  fs.chmodSync(javaPath, 0o755);
  return javaPath;
}

function makeMockRunner(options = {}) {
  const calls = [];
  const captured = [];
  const runner = (command, args, spawnOptions = {}) => {
    calls.push({ command, args, options: spawnOptions });
    if (options.failure) {
      return options.failure;
    }
    const inputZipFile = args[args.indexOf('--inputZipFile') + 1];
    const outputDir = args[args.indexOf('--outputDir') + 1];
    const ext = args[args.indexOf('--ext') + 1];
    const buffer = fs.readFileSync(inputZipFile);
    captured.push({
      inputZipFile,
      ext,
      outputDir,
      buffer,
      entries: readZip(buffer),
    });
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
      path.join(outputDir, `${options.projectName || 'clock'}.${ext}`),
      Buffer.from('FAKE-ARTIFACT-BYTES')
    );
    // Upstream ProjectBuilder also copies its generated debug keystore into outputDir;
    // the orchestrator must not move it to the final output location.
    fs.writeFileSync(path.join(outputDir, 'android.keystore'), Buffer.from('EPHEMERAL-KEY'));
    return { status: 0, stdout: 'mock build ok', stderr: '' };
  };
  runner.calls = calls;
  runner.captured = captured;
  return runner;
}

function entryNames(entries) {
  return entries.map((entry) => entry.name);
}

function entryData(entries, name) {
  const entry = entries.find((item) => item.name === name);
  assert.ok(entry, `missing archive entry ${name}`);
  return entry.data;
}

test('buildMainArgs constructs the upstream Main argument shape', () => {
  const args = buildMainArgs({
    inputZipFile: '/in/project.aia',
    outputDir: '/out',
    ext: 'apk',
    userName: 'ai2cli',
    dexCacheDir: '/cache',
  });
  assert.deepEqual(args, [
    '--inputZipFile',
    '/in/project.aia',
    '--userName',
    'ai2cli',
    '--outputDir',
    '/out',
    '--ext',
    'apk',
    '--dexCacheDir',
    '/cache',
  ]);

  const withoutDex = buildMainArgs({
    inputZipFile: '/in/project.aia',
    outputDir: '/out',
    ext: 'aab',
    userName: 'u',
  });
  assert.deepEqual(withoutDex, [
    '--inputZipFile',
    '/in/project.aia',
    '--userName',
    'u',
    '--outputDir',
    '/out',
    '--ext',
    'aab',
  ]);
  assert.equal(withoutDex.includes('--keystore'), false);
});

test('buildJavaCommand uses headless JVM args, wildcard classpath, and Main', () => {
  const command = buildJavaCommand({
    toolchainDir: '/toolchain/buildserver',
    javaPath: '/jdk/bin/java',
    inputZipFile: '/in/project.aia',
    outputDir: '/out',
    ext: 'apk',
    userName: 'ai2cli',
    dexCacheDir: '/dex',
  });
  assert.equal(command.java, '/jdk/bin/java');
  assert.deepEqual(command.args.slice(0, 5), [
    '-Djava.awt.headless=true',
    '-Dfile.encoding=UTF-8',
    '-cp',
    '/toolchain/buildserver/run/lib/*',
    'com.google.appinventor.buildserver.Main',
  ]);
  assert.deepEqual(command.args.slice(5), [
    '--inputZipFile',
    '/in/project.aia',
    '--userName',
    'ai2cli',
    '--outputDir',
    '/out',
    '--ext',
    'apk',
    '--dexCacheDir',
    '/dex',
  ]);
});

test('buildJavaCommand appends an external SDK classpath directory after run/lib/*', () => {
  const command = buildJavaCommand({
    toolchainDir: '/toolchain/buildserver',
    javaPath: '/jdk/bin/java',
    inputZipFile: '/in/project.aia',
    outputDir: '/out',
    ext: 'apk',
    sdkClasspathDir: '/sdk-payload',
  });
  assert.equal(command.args[3], `/toolchain/buildserver/run/lib/*${path.delimiter}/sdk-payload`);
});

test('CLI parser accepts build flags and rejects conflicting formats', () => {
  const defaults = parseArgs(['build', 'some-project']);
  assert.deepEqual(defaults.positional, ['build', 'some-project']);
  assert.equal(defaults.opts.buildExt, 'apk');

  const parsed = parseArgs([
    'build',
    'some-project',
    '--aab',
    '--out',
    'dist/app.aab',
    '--dex-cache',
    '/tmp/dex',
    '--keystore',
    'release.keystore',
    '--toolchain',
    '/tmp/toolchain',
    '--user-name',
    'builder',
  ]);
  assert.deepEqual(parsed.positional, ['build', 'some-project']);
  assert.equal(parsed.opts.buildExt, 'aab');
  assert.equal(parsed.opts.out, 'dist/app.aab');
  assert.equal(parsed.opts.dexCacheDir, '/tmp/dex');
  assert.equal(parsed.opts.keystore, 'release.keystore');
  assert.equal(parsed.opts.toolchain, '/tmp/toolchain');
  assert.equal(parsed.opts.userName, 'builder');

  assert.equal(parseArgs(['build', 'some-project', '--apk']).opts.buildExt, 'apk');
  assert.throws(
    () => parseArgs(['build', 'some-project', '--apk', '--aab']),
    /--apk.*--aab|both/i
  );
});

test('buildProject validates a project, exports fresh app-mode YAIL, runs Main args, moves artifact, and cleans temp', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const staleYail = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.yail');
  fs.writeFileSync(staleYail, 'STALE-YAIL-MUST-NOT-BE-PACKAGED');

  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const tmpRoot = path.join(tmp, 'work');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const dexCacheDir = path.join(tmp, 'dex-cache');
  const outPath = path.join(tmp, 'dist', 'clock.apk');
  const runner = makeMockRunner();

  const result = await buildProject({
    target: project,
    ext: 'apk',
    outPath,
    toolchainDir,
    javaPath: '/opt/fake-jdk/bin/java',
    dexCacheDir,
    tmpRoot,
    runner,
  });

  assert.equal(runner.calls.length, 1);
  const call = runner.calls[0];
  assert.equal(call.command, '/opt/fake-jdk/bin/java');
  assert.equal(call.args[0], '-Djava.awt.headless=true');
  assert.equal(call.args[1], '-Dfile.encoding=UTF-8');
  assert.equal(call.args[2], '-cp');
  assert.equal(call.args[3], path.join(toolchainDir, 'run', 'lib', '*'));
  assert.equal(call.args[4], 'com.google.appinventor.buildserver.Main');
  assert.equal(call.args.includes('--keystore'), false);
  const mainArgs = call.args.slice(5);
  assert.equal(mainArgs[mainArgs.indexOf('--ext') + 1], 'apk');
  assert.equal(mainArgs[mainArgs.indexOf('--userName') + 1], 'ai2cli');
  assert.equal(mainArgs[mainArgs.indexOf('--dexCacheDir') + 1], dexCacheDir);
  assert.ok(mainArgs.includes('--inputZipFile'));
  assert.ok(mainArgs.includes('--outputDir'));
  // The resolved JDK bin dir is prepended to PATH for buildserver child processes.
  assert.ok(call.options.env.PATH.startsWith('/opt/fake-jdk/bin' + path.delimiter));
  assert.equal(call.options.env.JAVA_HOME, '/opt/fake-jdk');

  assert.equal(runner.captured.length, 1);
  const entries = runner.captured[0].entries;
  const names = entryNames(entries);
  assert.ok(names.includes('youngandroidproject/project.properties'));
  assert.ok(names.includes('src/com/example/clock/Screen1.scm'));
  assert.ok(names.includes('src/com/example/clock/Screen1.bky'));
  assert.ok(names.includes('src/com/example/clock/Screen1.yail'));
  const yail = entryData(entries, 'src/com/example/clock/Screen1.yail').toString('utf8');
  assert.match(yail, /\(define-form com\.example\.clock\.Screen1 Screen1 #f\)/);
  assert.match(yail, /\(init-runtime\)/);
  assert.equal(yail.includes('STALE-YAIL-MUST-NOT-BE-PACKAGED'), false);

  assert.equal(result.outPath, outPath);
  assert.equal(result.ext, 'apk');
  assert.equal(result.projectName, 'clock');
  assert.equal(result.inputType, 'project');
  assert.equal(fs.readFileSync(outPath, 'utf8'), 'FAKE-ARTIFACT-BYTES');
  assert.equal(fs.existsSync(path.join(path.dirname(outPath), 'android.keystore')), false);
  assert.equal(fs.existsSync(path.join(project, 'android.keystore')), false);
  // Temp working dirs are removed in all cases.
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

test('buildProject uses the toolchain-scoped default DEX cache lazily and honors overrides', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const tmpRoot = path.join(tmp, 'work');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const cacheRoot = path.join(tmp, 'cache');
  const fingerprint = toolchainFingerprint(
    validateToolchainDir(toolchainDir, { platformId: `${process.platform}-${process.arch}` })
  );
  const expectedDefault = path.join(cacheRoot, 'dex', fingerprint);
  assert.equal(fs.existsSync(expectedDefault), false);

  const defaultRunner = makeMockRunner();
  const defaultResult = await buildProject({
    target: project,
    ext: 'apk',
    outPath: path.join(tmp, 'default.apk'),
    toolchainDir,
    cacheRoot,
    tmpRoot,
    runner: defaultRunner,
    env: { AI2CLI_DEX_CACHE: '' },
  });
  const defaultArgs = defaultRunner.calls[0].args;
  assert.equal(defaultArgs[defaultArgs.indexOf('--dexCacheDir') + 1], expectedDefault);
  assert.equal(defaultResult.dexCacheDir, expectedDefault);
  assert.equal(fs.existsSync(expectedDefault), true);

  // AI2CLI_DEX_CACHE is an exact override of the scoped default.
  const envCache = path.join(tmp, 'env-dex');
  const envRunner = makeMockRunner();
  await buildProject({
    target: project,
    ext: 'apk',
    outPath: path.join(tmp, 'env.apk'),
    toolchainDir,
    cacheRoot,
    tmpRoot,
    runner: envRunner,
    env: { AI2CLI_DEX_CACHE: envCache },
  });
  const envArgs = envRunner.calls[0].args;
  assert.equal(envArgs[envArgs.indexOf('--dexCacheDir') + 1], envCache);
  assert.equal(fs.existsSync(envCache), true);

  // --dex-cache wins over AI2CLI_DEX_CACHE.
  const flagCache = path.join(tmp, 'flag-dex');
  const flagRunner = makeMockRunner();
  await buildProject({
    target: project,
    ext: 'apk',
    outPath: path.join(tmp, 'flag.apk'),
    toolchainDir,
    cacheRoot,
    dexCacheDir: flagCache,
    tmpRoot,
    runner: flagRunner,
    env: { AI2CLI_DEX_CACHE: envCache },
  });
  const flagArgs = flagRunner.calls[0].args;
  assert.equal(flagArgs[flagArgs.indexOf('--dexCacheDir') + 1], flagCache);
  assert.equal(fs.existsSync(flagCache), true);
});

test('buildProject accepts a prepacked .aia, defaults output to <ProjectName>.<ext>, and rejects .aia without .yail', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const aiaPath = path.join(tmp, 'clock-input.aia');
  const exported = await exportAia({ projectDir: project, outPath: aiaPath });
  assert.ok(exported.entries.includes('src/com/example/clock/Screen1.yail'));

  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const tmpRoot = path.join(tmp, 'work');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const cwd = path.join(tmp, 'cwd');
  fs.mkdirSync(cwd, { recursive: true });
  const dexCacheDir = path.join(tmp, 'dex-cache');
  const runner = makeMockRunner();

  const result = await buildProject({
    target: aiaPath,
    ext: 'aab',
    cwd,
    toolchainDir,
    dexCacheDir,
    tmpRoot,
    runner,
  });

  assert.equal(runner.calls.length, 1);
  const call = runner.calls[0];
  assert.equal(call.args[call.args.indexOf('--inputZipFile') + 1], aiaPath);
  assert.equal(call.args[call.args.indexOf('--ext') + 1], 'aab');
  assert.equal(result.inputType, 'aia');
  assert.equal(result.ext, 'aab');
  assert.equal(result.projectName, 'clock');
  assert.equal(result.outPath, path.join(cwd, 'clock.aab'));
  assert.equal(fs.readFileSync(result.outPath, 'utf8'), 'FAKE-ARTIFACT-BYTES');
  assert.deepEqual(fs.readdirSync(tmpRoot), []);

  const noYailPath = path.join(tmp, 'no-yail.aia');
  await exportAia({ projectDir: project, outPath: noYailPath, includeYail: false });
  const noYailRunner = makeMockRunner();
  await assert.rejects(
    buildProject({
      target: noYailPath,
      ext: 'apk',
      outPath: path.join(tmp, 'no-yail.apk'),
      toolchainDir,
      tmpRoot,
      runner: noYailRunner,
    }),
    /\.yail/
  );
  assert.equal(noYailRunner.calls.length, 0);
  assert.equal(fs.existsSync(path.join(tmp, 'no-yail.apk')), false);
});

test('buildProject refuses an invalid project before invoking the buildserver', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  fs.writeFileSync(
    path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.bky'),
    '<xml><block><broken>'
  );
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const runner = makeMockRunner();
  const outPath = path.join(tmp, 'out.apk');

  await assert.rejects(
    buildProject({
      target: project,
      ext: 'apk',
      outPath,
      toolchainDir,
      tmpRoot: tmp,
      runner,
    }),
    /Project validation failed[\s\S]*Screen1\.bky|Project validation failed/i
  );
  assert.equal(runner.calls.length, 0);
  assert.equal(fs.existsSync(outPath), false);
});

test('buildProject rejects project-directory theme mismatch before invoking the buildserver', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const propertiesPath = path.join(project, 'youngandroidproject', 'project.properties');
  fs.appendFileSync(propertiesPath, 'theme=Classic\n', 'utf8');
  const scmPath = path.join(project, 'src', 'com', 'example', 'clock', 'Screen1.scm');
  fs.writeFileSync(
    scmPath,
    fs
      .readFileSync(scmPath, 'utf8')
      .replace('"Title":"ClockTest"', '"Title":"ClockTest","Theme":"AppTheme"'),
    'utf8'
  );
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const runner = makeMockRunner();
  const outPath = path.join(tmp, 'out.apk');

  await assert.rejects(
    buildProject({
      target: project,
      ext: 'apk',
      outPath,
      toolchainDir,
      tmpRoot: tmp,
      runner,
    }),
    /Project validation failed[\s\S]*screen Theme "AppTheme" does not match project\.properties theme "Classic"/
  );
  assert.equal(runner.calls.length, 0);
  assert.equal(fs.existsSync(outPath), false);
});

test('buildProject rejects prepacked .aia theme mismatch before invoking the buildserver', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const baseAia = path.join(tmp, 'base.aia');
  await exportAia({ projectDir: project, outPath: baseAia });
  const entries = readZip(fs.readFileSync(baseAia))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const propsEntry = entries.find(
    (entry) => entry.name === 'youngandroidproject/project.properties'
  );
  propsEntry.data = Buffer.from(
    propsEntry.data.toString('utf8') + 'theme=Classic\n',
    'utf8'
  );
  const scmEntry = entries.find((entry) => entry.name.endsWith('/Screen1.scm'));
  scmEntry.data = Buffer.from(
    scmEntry.data
      .toString('utf8')
      .replace('"Title":"ClockTest"', '"Title":"ClockTest","Theme":"AppTheme"'),
    'utf8'
  );
  const mismatchedAia = path.join(tmp, 'mismatched-theme.aia');
  fs.writeFileSync(mismatchedAia, createZip(entries));
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const runner = makeMockRunner();
  const outPath = path.join(tmp, 'out.apk');

  await assert.rejects(
    buildProject({
      target: mismatchedAia,
      ext: 'apk',
      outPath,
      toolchainDir,
      tmpRoot: tmp,
      runner,
    }),
    /Invalid \.aia archive:[\s\S]*screen Theme "AppTheme" does not match project\.properties theme "Classic"/
  );
  assert.equal(runner.calls.length, 0);
  assert.equal(fs.existsSync(outPath), false);
});

test('buildProject reports missing toolchain and missing JDK with actionable messages', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const outPath = path.join(tmp, 'out.apk');
  const emptyToolchain = path.join(tmp, 'empty-toolchain');
  fs.mkdirSync(emptyToolchain, { recursive: true });
  const runner = makeMockRunner();

  await assert.rejects(
    buildProject({
      target: project,
      ext: 'apk',
      outPath,
      toolchainDir: emptyToolchain,
      tmpRoot: tmp,
      runner,
    }),
    /toolchain install[\s\S]*--toolchain|toolchain install/i
  );
  assert.equal(runner.calls.length, 0);
  assert.equal(fs.existsSync(outPath), false);

  const aiaPath = path.join(tmp, 'clock.aia');
  await exportAia({ projectDir: project, outPath: aiaPath });
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const enoent = Object.assign(new Error('spawnSync java ENOENT'), { code: 'ENOENT' });
  await assert.rejects(
    buildProject({
      target: aiaPath,
      ext: 'apk',
      outPath,
      toolchainDir,
      cacheRoot: path.join(tmp, 'cache'),
      tmpRoot: tmp,
      runner: makeMockRunner({ failure: { error: enoent } }),
    }),
    /Java runtime not found[\s\S]*JDK|JAVA_HOME/i
  );
});

test('buildProject strips ANSI and includes output tail when buildserver exits non-zero', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const aiaPath = path.join(tmp, 'clock.aia');
  await exportAia({ projectDir: project, outPath: aiaPath });
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const failure = {
    status: 1,
    stdout: '',
    stderr: '\x1b[31m[RunD8] ERROR: d8 failed.\x1b[0m\nexact-tail-marker\n',
  };
  await assert.rejects(
    buildProject({
      target: aiaPath,
      ext: 'apk',
      outPath: path.join(tmp, 'out.apk'),
      toolchainDir,
      cacheRoot: path.join(tmp, 'cache'),
      tmpRoot: tmp,
      runner: makeMockRunner({ failure }),
    }),
    (err) => {
      assert.match(err.message, /Buildserver failed \(exit 1\)/);
      assert.match(err.message, /d8 failed/);
      assert.match(err.message, /exact-tail-marker/);
      assert.equal(err.message.includes('\x1b'), false);
      return true;
    }
  );
});

test('buildProject injects --keystore into the temporary .aia and never passes it to Main', async () => {
  const tmp = makeTemp();
  const project = copySample(tmp);
  const keystorePath = path.join(tmp, 'release.keystore');
  fs.writeFileSync(keystorePath, 'TEST-KEYSTORE-BYTES');
  const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
  const tmpRoot = path.join(tmp, 'work');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const outPath = path.join(tmp, 'out.apk');
  const runner = makeMockRunner();

  const result = await buildProject({
    target: project,
    ext: 'apk',
    outPath,
    keystorePath,
    toolchainDir,
    dexCacheDir: path.join(tmp, 'dex'),
    tmpRoot,
    runner,
  });

  assert.equal(runner.calls.length, 1);
  assert.equal(runner.calls[0].args.includes('--keystore'), false);
  const entries = runner.captured[0].entries;
  assert.equal(entryData(entries, 'android.keystore').toString('utf8'), 'TEST-KEYSTORE-BYTES');
  assert.equal(fs.readFileSync(result.outPath, 'utf8'), 'FAKE-ARTIFACT-BYTES');
  assert.equal(fs.existsSync(path.join(path.dirname(outPath), 'android.keystore')), false);
  assert.deepEqual(fs.readdirSync(tmpRoot), []);

  await assert.rejects(
    buildProject({
      target: project,
      ext: 'apk',
      outPath: path.join(tmp, 'missing-key.apk'),
      keystorePath: path.join(tmp, 'does-not-exist.keystore'),
      toolchainDir,
      tmpRoot,
      runner: makeMockRunner(),
    }),
    /Keystore not found/i
  );
});

test('CLI build command defaults to the current directory and surfaces actionable errors', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /ai2cli build \[<project-dir \| \.aia>\]/);
  assert.match(help.stdout, /--apk/);
  assert.match(help.stdout, /--aab/);

  const buildHelp = runCli(['help', 'build']);
  assert.equal(buildHelp.status, 0, buildHelp.stderr);
  assert.match(buildHelp.stdout, /target defaults to the current directory/i);

  const tmp = makeTemp();
  const invalid = copySample(tmp);
  fs.writeFileSync(
    path.join(invalid, 'src', 'com', 'example', 'clock', 'Screen1.bky'),
    '<xml><block>'
  );
  const invalidOut = path.join(tmp, 'invalid.apk');
  const refused = runCli(['build', '--out', invalidOut], { cwd: invalid });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Project validation failed/i);
  assert.equal(fs.existsSync(invalidOut), false);

  const valid = path.join(tmp, 'valid');
  fs.cpSync(SAMPLE, valid, { recursive: true });
  const emptyToolchain = path.join(tmp, 'empty-toolchain');
  fs.mkdirSync(emptyToolchain, { recursive: true });
  const noToolchain = runCli([
    'build',
    valid,
    '--apk',
    '--out',
    path.join(tmp, 'no-toolchain.apk'),
    '--toolchain',
    emptyToolchain,
  ]);
  assert.notEqual(noToolchain.status, 0);
  assert.match(noToolchain.stderr, /toolchain install/i);
  assert.equal(/^\s+at\s/m.test(noToolchain.stderr), false);
});

test(
  'CLI build with no target builds the current directory and writes the default output there',
  { skip: process.platform === 'win32' ? 'fake Java executable is a POSIX shell script' : false },
  () => {
    const tmp = makeTemp();
    const project = copySample(tmp);
    const toolchainDir = makeFakeToolchain(path.join(tmp, 'toolchain'));
    const fakeJava = makeFakeJava(path.join(tmp, 'fake-jdk'));
    const dexCacheDir = path.join(tmp, 'dex-cache');
    const expectedOut = path.join(project, 'clock.apk');

    const result = runCli(
      ['build', '--apk', '--toolchain', toolchainDir, '--dex-cache', dexCacheDir],
      {
        cwd: project,
        env: { ...process.env, AI2CLI_JAVA: fakeJava },
      }
    );

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(result.stdout.includes(`Built ${expectedOut}`), result.stdout);
    assert.match(result.stdout, /input: validated project directory/);
    assert.match(result.stdout, /project: clock/);
    assert.equal(fs.readFileSync(expectedOut, 'utf8'), 'FAKE-DEFAULT-TARGET-ARTIFACT');
    assert.equal(fs.existsSync(path.join(project, 'android.keystore')), false);
  }
);
