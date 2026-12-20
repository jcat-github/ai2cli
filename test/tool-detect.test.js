'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { detectJava, detectAnt, findExecutableOnPath } = require('../src/tool-detect');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeExecutable(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
}

test('detectJava/detectAnt auto-detect standard tool directories', () => {
  const tmp = tempDir('ai2cli-tool-detect-');
  const javaPath = path.join(tmp, 'jdk-17', 'bin', 'java');
  const antPath = path.join(tmp, 'apache-ant-1.10.15', 'bin', 'ant');
  writeExecutable(javaPath);
  writeExecutable(antPath);
  const env = { PATH: '', HOME: path.join(tmp, 'empty-home') };

  const java = detectJava({ env, searchRoots: [tmp] });
  assert.equal(java.found, true);
  assert.equal(java.source, 'auto');
  assert.equal(java.path, javaPath);

  const ant = detectAnt({ env, searchRoots: [tmp] });
  assert.equal(ant.found, true);
  assert.equal(ant.source, 'auto');
  assert.equal(ant.path, antPath);
});

test('explicit paths and PATH lookup take precedence over auto-detection', () => {
  const tmp = tempDir('ai2cli-tool-precedence-');
  const searchRoot = path.join(tmp, 'jdks');
  const autoJava = path.join(searchRoot, 'jdk-17', 'bin', 'java');
  const binDir = path.join(tmp, 'path-bin');
  const pathJava = path.join(binDir, 'java');
  writeExecutable(autoJava);
  writeExecutable(pathJava);
  const env = { PATH: binDir, HOME: path.join(tmp, 'empty-home') };

  assert.equal(findExecutableOnPath('java', env), pathJava);
  const viaPath = detectJava({ env, searchRoots: [searchRoot] });
  assert.equal(viaPath.path, pathJava);
  assert.equal(viaPath.source, 'PATH');

  const explicit = detectJava({
    env,
    javaPath: '/custom/bin/java',
    searchRoots: [searchRoot],
  });
  assert.equal(explicit.path, '/custom/bin/java');
  assert.equal(explicit.source, 'explicit');

  const noPathEnv = { PATH: '', HOME: path.join(tmp, 'empty-home') };
  const viaHome = detectJava({
    env: { ...noPathEnv, JAVA_HOME: path.join(tmp, 'java-home') },
    searchRoots: [searchRoot],
  });
  assert.equal(viaHome.found, true);
  assert.equal(viaHome.path, autoJava);
  assert.equal(viaHome.source, 'auto');

  const missing = detectJava({
    env: noPathEnv,
    searchRoots: [path.join(tmp, 'none')],
  });
  assert.equal(missing.found, false);
  assert.equal(missing.path, 'java');
});
