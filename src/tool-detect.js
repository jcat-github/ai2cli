'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';

function isExecutableFile(candidate) {
  try {
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) {
      return false;
    }
    if (!IS_WIN) {
      fs.accessSync(candidate, fs.constants.X_OK);
    }
    return true;
  } catch (_) {
    return false;
  }
}

function findExecutableOnPath(name, env = process.env) {
  const pathValue = env.PATH || '';
  if (!pathValue) {
    return null;
  }
  const extensions = IS_WIN
    ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';')
    : [''];
  for (const dir of pathValue.split(path.delimiter)) {
    if (!dir) {
      continue;
    }
    for (const ext of extensions) {
      const candidate = path.join(dir, name + ext);
      if (isExecutableFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function homeDir(env) {
  return env.HOME || env.USERPROFILE || os.homedir();
}

function defaultJavaRoots(env) {
  const home = homeDir(env);
  return [
    '/usr/lib/jvm',
    '/usr/lib64/jvm',
    '/usr/java',
    '/usr/local',
    '/opt',
    '/opt/android-studio/jbr',
    path.join(home, '.sdkman', 'candidates', 'java'),
    path.join(home, '.jdks'),
    '/tmp/toolchain',
    path.join(home, 'android_app', 'toolchain'),
    path.join(home, 'android-studio', 'jbr'),
  ];
}

function defaultAntRoots(env) {
  const home = homeDir(env);
  return [
    '/usr/share/ant',
    '/usr/local',
    '/opt',
    '/usr/share', // e.g. /usr/share/apache-ant-<version>
    path.join(home, '.sdkman', 'candidates', 'ant'),
    '/tmp/toolchain',
    path.join(home, 'android_app', 'toolchain'),
  ];
}

function findInRoots(roots, relativeCandidates) {
  for (const root of roots) {
    if (!root) {
      continue;
    }
    // Prefer the root itself (e.g. /opt/android-studio/jbr or /usr/share/ant),
    // then versioned subdirectories (e.g. /usr/lib/jvm/java-17-openjdk).
    let names = [];
    try {
      names = fs.readdirSync(root).sort().reverse();
    } catch (_) {
      names = [];
    }
    const candidates = [];
    for (const rel of relativeCandidates) {
      candidates.push(path.join(root, rel));
    }
    for (const name of names) {
      for (const rel of relativeCandidates) {
        candidates.push(path.join(root, name, rel));
      }
    }
    for (const candidate of candidates) {
      if (isExecutableFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * Resolve a java executable. Precedence: explicit path/AI2CLI_JAVA, JAVA_HOME,
 * PATH, then standard Linux JDK locations.
 *
 * @returns {{path: string, source: string, found: boolean}}
 */
function detectJava(options = {}) {
  const env = options.env || process.env;
  const explicit = options.javaPath || env.AI2CLI_JAVA;
  if (explicit) {
    return { path: explicit, source: 'explicit', found: true };
  }
  const exe = IS_WIN ? 'java.exe' : 'java';
  let homeCandidate = null;
  if (env.JAVA_HOME) {
    homeCandidate = path.join(env.JAVA_HOME, 'bin', exe);
    if (isExecutableFile(homeCandidate)) {
      return { path: homeCandidate, source: 'JAVA_HOME', found: true };
    }
  }
  const pathHit = findExecutableOnPath(exe, env);
  if (pathHit) {
    return { path: pathHit, source: 'PATH', found: true };
  }
  const roots = options.searchRoots || defaultJavaRoots(env);
  const detected = findInRoots(roots, [`bin/${exe}`, `jre/bin/${exe}`]);
  if (detected) {
    return { path: detected, source: 'auto', found: true };
  }
  return {
    path: homeCandidate || exe,
    source: env.JAVA_HOME ? 'JAVA_HOME' : 'PATH',
    found: false,
  };
}

/**
 * Resolve an ant executable. Precedence: explicit path/AI2CLI_ANT, ANT_HOME,
 * PATH, then standard Linux Ant locations.
 *
 * @returns {{path: string, source: string, found: boolean}}
 */
function detectAnt(options = {}) {
  const env = options.env || process.env;
  const explicit = options.antPath || env.AI2CLI_ANT;
  if (explicit) {
    return { path: explicit, source: 'explicit', found: true };
  }
  const exe = IS_WIN ? 'ant.bat' : 'ant';
  let homeCandidate = null;
  if (env.ANT_HOME) {
    homeCandidate = path.join(env.ANT_HOME, 'bin', exe);
    if (isExecutableFile(homeCandidate)) {
      return { path: homeCandidate, source: 'ANT_HOME', found: true };
    }
  }
  const pathHit = findExecutableOnPath(exe, env);
  if (pathHit) {
    return { path: pathHit, source: 'PATH', found: true };
  }
  const roots = options.searchRoots || defaultAntRoots(env);
  const detected = findInRoots(roots, [`bin/${exe}`]);
  if (detected) {
    return { path: detected, source: 'auto', found: true };
  }
  return {
    path: homeCandidate || exe,
    source: env.ANT_HOME ? 'ANT_HOME' : 'PATH',
    found: false,
  };
}

module.exports = {
  detectJava,
  detectAnt,
  findExecutableOnPath,
  isExecutableFile,
};
