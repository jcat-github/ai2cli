#!/usr/bin/env node
'use strict';

// Companion verification harness for the preview bridge.
//
// Default mode is fully offline: it starts a protocol-faithful mock Companion
// (HMAC-SHA1 /_newblocks with the upstream seq window, secure /_getversion seq
// reset, blocking /_values long-poll, and a bounded request/session pool) and
// drives createPreviewBridge through:
//   connect -> button event -> screen switch -> subsequent event -> reconnect
//
// Mock mode runs in CI on every PR. Real-device mode is opt-in for a device the
// operator configured.
//
// Real-device mode is explicit (--real or --companion-url) and never runs in
// default tests/CI. It verifies connection/push/poll health against a Companion
// the operator configured (for example after `adb forward tcp:8001 tcp:8001`
// and a `rundirect` launch) and prints prompts for the manual button and
// navigation events it cannot synthesize.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const {
  createPreviewBridge,
  hmacSha1Hex,
  parseSimpleProperties,
  findScreenFiles,
} = require('../src/preview-companion');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_PROJECT = path.join(REPO_ROOT, 'examples', 'sample-project');
const DEFAULT_COMPANION_URL = 'http://127.0.0.1:8001';
const COMPANION_PACKAGE = 'edu.mit.appinventor.aicompanion3';
// Upstream RetValManager.fetch(true) blocks for up to ~10 seconds.
const DEFAULT_HOLD_MS = 10000;
// Upstream NanoHTTPD uses ThreadPoolExecutor(2, 10, ..., new SynchronousQueue()):
// a long /_values poll occupies a session/thread, so more than 10 concurrent
// requests (or leaked abandoned polls) exhaust the pool.
const DEFAULT_MAX_SESSIONS = 10;
const DEFAULT_MAX_VALUES = 10;
const DEFAULT_STEP_TIMEOUT_MS = 30000;
const DEFAULT_MANUAL_TIMEOUT_MS = 120000;

function helpText() {
  return [
    'Usage: node scripts/verify-preview-companion.js [options]',
    '',
    'Preview bridge verification harness. Default mode is offline: it starts a',
    'protocol-faithful mock Companion and drives the bridge through',
    'connect -> button event -> screen switch -> subsequent event -> reconnect.',
    '',
    'Modes:',
    '  (default)                 Offline mock Companion (no device or network)',
    '  --real                    Real Companion at http://127.0.0.1:8001',
    '  --companion-url <url>     Real Companion at <url> (implies --real; e.g.',
    '                            http://127.0.0.1:8001 after adb forward)',
    '  --mock                    Force offline mock mode (default)',
    '  --legacy                  Model/target a LAN Legacy Companion: the secure',
    '                            /_getversion seq reset is off; real mode',
    '                            requires --hmac-key (the session code)',
    '  --hmac-key <key>          HMAC key (mock default: emulator, or abcabc',
    '                            with --legacy; real USB direct default:',
    '                            emulator; real --legacy requires the code)',
    '',
    'Mock server options:',
    '  --hold-ms <ms>            /_values blocking duration (default 10000, max 14000)',
    '  --max-sessions <n>        HTTP session pool limit (default 10, matching',
    '                            the pinned NanoHTTPD ThreadPoolExecutor max)',
    '  --max-values <n>          Max concurrent /_values requests (default 10)',
    '',
    'General options:',
    '  --project <dir>           Project to copy (default examples/sample-project)',
    '  --step-timeout-ms <ms>    Automated step timeout (default 30000)',
    '  --manual-timeout-ms <ms>  Operator wait timeout in real mode (default 120000)',
    '  --verbose                 Mock mode: stream bridge logs to stderr',
    '                            (real mode always streams them)',
    '  --help                    Show this help',
    '',
    'Real USB direct setup (run before --real/--companion-url):',
    '  adb reverse tcp:<bridgePort> tcp:<bridgePort>',
    '  adb forward tcp:8001 tcp:8001',
    '  adb shell am start -a android.intent.action.VIEW \\',
    '    -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true',
    '',
    'LAN Legacy real mode:',
    '  node scripts/verify-preview-companion.js --companion-url http://<device-ip>:8001 \\',
    '    --legacy --hmac-key <session-code>',
    '',
    'Exit codes: 0 = all checks passed, 1 = failure or usage error.',
  ].join('\n');
}

function takeValue(arg, argv, index) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${arg} requires a value`);
  }
  return value;
}

function parsePositiveInt(name, value, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!/^\d+$/.test(String(value))) {
    throw new Error(`${name} expects an integer, got "${value}"`);
  }
  const number = Number(value);
  if (number < min || number > max) {
    throw new Error(`${name} must be between ${min} and ${max}, got ${value}`);
  }
  return number;
}

function parseArgs(argv) {
  const options = {
    mode: null,
    companionUrl: null,
    real: false,
    mock: false,
    legacy: false,
    hmacKey: null,
    holdMs: DEFAULT_HOLD_MS,
    maxSessions: DEFAULT_MAX_SESSIONS,
    maxValues: DEFAULT_MAX_VALUES,
    project: DEFAULT_PROJECT,
    stepTimeoutMs: DEFAULT_STEP_TIMEOUT_MS,
    manualTimeoutMs: DEFAULT_MANUAL_TIMEOUT_MS,
    verbose: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--real':
        options.real = true;
        break;
      case '--mock':
        options.mock = true;
        break;
      case '--companion-url':
        options.companionUrl = takeValue(arg, argv, i++);
        break;
      case '--legacy':
        options.legacy = true;
        break;
      case '--hmac-key':
        options.hmacKey = takeValue(arg, argv, i++);
        break;
      case '--hold-ms':
        options.holdMs = parsePositiveInt(arg, takeValue(arg, argv, i++), {
          min: 0,
          max: 14000,
        });
        break;
      case '--max-sessions':
        options.maxSessions = parsePositiveInt(arg, takeValue(arg, argv, i++), { max: 1000 });
        break;
      case '--max-values':
        options.maxValues = parsePositiveInt(arg, takeValue(arg, argv, i++), { max: 1000 });
        break;
      case '--project':
        options.project = takeValue(arg, argv, i++);
        break;
      case '--step-timeout-ms':
        options.stepTimeoutMs = parsePositiveInt(arg, takeValue(arg, argv, i++), { max: 3600000 });
        break;
      case '--manual-timeout-ms':
        options.manualTimeoutMs = parsePositiveInt(arg, takeValue(arg, argv, i++), {
          max: 3600000,
        });
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (options.help) {
    options.mode = 'help';
    return options;
  }
  if (options.mock && (options.real || options.companionUrl)) {
    throw new Error('--mock cannot be combined with --real or --companion-url');
  }
  if (options.companionUrl || options.real) {
    options.mode = 'real';
    if (!options.companionUrl) {
      options.companionUrl = DEFAULT_COMPANION_URL;
    }
  } else {
    options.mode = 'mock';
  }
  if (options.mode === 'real' && options.legacy && !options.hmacKey) {
    throw new Error(
      '--hmac-key is required with --legacy in real mode (use the six-letter Companion session code)'
    );
  }
  if (!options.hmacKey) {
    options.hmacKey = options.legacy ? 'abcabc' : 'emulator';
  }
  return options;
}

function waitFor(predicate, { timeoutMs = 30000, intervalMs = 50, label = 'condition' } = {}) {
  const start = Date.now();
  return (async () => {
    for (;;) {
      const value = predicate();
      if (value) {
        return value;
      }
      if (Date.now() - start > timeoutMs) {
        throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  })();
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * Start an in-process, protocol-faithful mock Companion.
 *
 * Modelled pinned behavior:
 * - GET /_getversion returns version/fqcn/package; in secure mode it resets the
 *   phone sequence counter to 1 (and the real Companion also clears the form).
 * - POST /_newblocks verifies HMAC-SHA1(code + seq + blockid) and accepts seq
 *   when phoneSeq === seq or phoneSeq === seq + 1 (the upstream "Seq Fixup"
 *   window), then stores phoneSeq = seq + 1.
 * - POST /_values blocks for holdValuesMs (like RetValManager.fetch(true)),
 *   with a cap on concurrent /_values requests.
 * - Every request occupies one of maxSessions modelled HTTPD sessions; when
 *   the pool is full the connection is rejected like the upstream
 *   ThreadPoolExecutor + SynchronousQueue would fail to hand off.
 * - PUT /?filename=... stores asset bytes and replies OK.
 */
function startMockCompanion({
  hmacKey = 'emulator',
  secure = true,
  holdValuesMs = DEFAULT_HOLD_MS,
  maxSessions = DEFAULT_MAX_SESSIONS,
  maxValues = DEFAULT_MAX_VALUES,
  version = '2.81',
  port = 0,
} = {}) {
  const state = {
    secure,
    holdValuesMs,
    maxSessions,
    maxValues,
    versions: 0,
    posts: [],
    puts: [],
    assets: new Map(),
    seq: 1,
    valuesRequests: 0,
    activeValues: 0,
    maxActiveValues: 0,
    valuesAborted: 0,
    valuesRejected: 0,
    valuesTimedOut: 0,
    valuesPending: [],
    valuesWaiters: [],
    activeSessions: 0,
    maxActiveSessions: 0,
    rejectedSessions: 0,
    macErrors: [],
    seqErrors: [],
    protocolErrors: [],
    failNextNewblocks: false,
  };

  const emitValues = (values) => {
    const waiter = state.valuesWaiters.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(values);
      return true;
    }
    state.valuesPending.push(...values);
    return false;
  };

  const handleValues = async (req, res) => {
    if (state.activeValues >= state.maxValues) {
      state.valuesRejected++;
      state.protocolErrors.push(
        `/_values rejected: max concurrent ${state.maxValues} reached`
      );
      sendJson(res, 503, {
        status: 'TOO_MANY_REQUESTS',
        message: 'max concurrent /_values reached',
      });
      return;
    }
    state.valuesRequests++;
    state.activeValues++;
    state.maxActiveValues = Math.max(state.maxActiveValues, state.activeValues);

    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        state.activeValues--;
      }
    };
    let responded = false;
    let aborted = false;
    let waiter = null;

    const cancelWaiter = () => {
      if (!waiter) {
        return;
      }
      const current = waiter;
      waiter = null;
      const index = state.valuesWaiters.indexOf(current);
      if (index >= 0) {
        state.valuesWaiters.splice(index, 1);
      }
      clearTimeout(current.timer);
      current.resolve([]);
    };

    res.on('close', () => {
      if (responded) {
        return;
      }
      aborted = true;
      state.valuesAborted++;
      cancelWaiter();
      release();
    });

    try {
      if (req.method === 'POST') {
        await readRequestBody(req);
      }
      let values = state.valuesPending.splice(0);
      if (values.length === 0 && state.holdValuesMs > 0 && !aborted) {
        values = await new Promise((resolveOuter) => {
          if (state.valuesPending.length > 0) {
            resolveOuter(state.valuesPending.splice(0));
            return;
          }
          const current = {
            resolve: (result) => {
              if (waiter === current) {
                waiter = null;
              }
              resolveOuter(result);
            },
            timer: null,
          };
          waiter = current;
          current.timer = setTimeout(() => {
            const index = state.valuesWaiters.indexOf(current);
            if (index >= 0) {
              state.valuesWaiters.splice(index, 1);
            }
            if (waiter === current) {
              waiter = null;
            }
            state.valuesTimedOut++;
            resolveOuter([]);
          }, state.holdValuesMs);
          state.valuesWaiters.push(current);
        });
      }
      if (aborted || state.closed) {
        release();
        return;
      }
      responded = true;
      release();
      if (!res.destroyed && !res.writableEnded) {
        sendJson(res, 200, { status: 'OK', values });
      }
    } catch (err) {
      state.protocolErrors.push(`/_values: ${err.message}`);
      if (!responded) {
        responded = true;
        release();
        if (!res.destroyed && !res.writableEnded) {
          sendJson(res, 500, { status: 'ERROR', message: err.message });
        }
      }
    }
  };

  const handle = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/_getversion') {
      state.versions++;
      if (state.secure) {
        // Secure (USB direct/emulator): pinned AppInvHTTPD sets seq = 1 and
        // posts form.clear() when /_getversion is called.
        state.seq = 1;
      }
      sendJson(res, 200, {
        version,
        fingerprint: 'verify-preview-mock',
        installer: 'verify-preview',
        package: COMPANION_PACKAGE,
        fqcn: true,
      });
      return;
    }

    if (url.pathname === '/_newblocks' && (req.method === 'POST' || req.method === 'GET')) {
      const body = req.method === 'POST' ? await readRequestBody(req) : Buffer.alloc(0);
      const params = new URLSearchParams(body.toString('utf8'));
      for (const [key, value] of url.searchParams) {
        if (!params.has(key)) {
          params.set(key, value);
        }
      }
      if (state.failNextNewblocks) {
        state.failNextNewblocks = false;
        req.socket.destroy();
        return;
      }
      const code = params.get('code') || '';
      const seq = params.get('seq') || '';
      const blockid = params.get('blockid') || '';
      const mac = params.get('mac') || '';
      const iseq = Number(seq);
      const expected = hmacSha1Hex(hmacKey, code + seq + blockid);
      if (mac !== expected) {
        state.macErrors.push({ expected, got: mac, seq, blockid });
        sendJson(res, 200, { status: 'BAD', message: 'Security Error: Invalid MAC' });
        return;
      }
      if (!(state.seq === iseq || state.seq === iseq + 1)) {
        state.seqErrors.push({ expected: state.seq, got: iseq, blockid });
        sendJson(res, 200, { status: 'BAD', message: 'Security Error: Invalid Seq' });
        return;
      }
      state.seq = iseq + 1;
      state.posts.push({ seq: iseq, blockid, code });
      sendJson(res, 200, {
        status: 'OK',
        values: [{ type: 'return', blockid, status: 'OK', value: '*nothing*' }],
      });
      return;
    }

    if (url.pathname === '/_values' && (req.method === 'POST' || req.method === 'GET')) {
      await handleValues(req, res);
      return;
    }

    if (url.pathname === '/_extensions' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('OK');
      return;
    }

    if (req.method === 'PUT') {
      const filename = url.searchParams.get('filename');
      const body = await readRequestBody(req);
      if (!filename || filename.includes('..')) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('NOTOK');
        return;
      }
      state.puts.push({ filename, bytes: body.length });
      state.assets.set(filename, body);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK');
      return;
    }

    sendJson(res, 404, { status: 'NOT_FOUND' });
  };

  const server = http.createServer((req, res) => {
    if (state.activeSessions >= state.maxSessions) {
      state.rejectedSessions++;
      state.protocolErrors.push(
        `session pool exhausted (${state.maxSessions}) on ${req.method} ${req.url}`
      );
      req.socket.destroy();
      return;
    }
    state.activeSessions++;
    state.maxActiveSessions = Math.max(state.maxActiveSessions, state.activeSessions);
    let released = false;
    const releaseSession = () => {
      if (!released) {
        released = true;
        state.activeSessions--;
      }
    };
    res.on('finish', releaseSession);
    res.on('close', releaseSession);
    handle(req, res).catch((err) => {
      state.protocolErrors.push(`request ${req.method} ${req.url}: ${err.message}`);
      if (!res.headersSent) {
        try {
          sendJson(res, 500, { status: 'ERROR', message: err.message });
        } catch (_) {
          // ignore, the client may already be gone
        }
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        state,
        emitValues,
        close: () => {
          state.closed = true;
          for (const waiter of state.valuesWaiters.splice(0)) {
            clearTimeout(waiter.timer);
            waiter.resolve([]);
          }
          return new Promise((done) => {
            server.close(() => done());
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
          });
        },
      });
    });
  });
}

// Resolve a path through symlinks for the portion that already exists. Used to
// make sure copied projects cannot make the harness write outside its temp copy
// (for example via project.properties source/assets values or symlinked dirs).
function resolveForContainment(target) {
  const absolute = path.resolve(target);
  let existing = absolute;
  const trailing = [];
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) {
      break;
    }
    trailing.unshift(path.basename(existing));
    existing = parent;
  }
  let realExisting = existing;
  try {
    realExisting = fs.realpathSync(existing);
  } catch (_) {
    // Fall back to the lexical path when the existing prefix cannot be resolved.
  }
  return path.join(realExisting, ...trailing);
}

function assertInsideProject(projectDir, target, label) {
  const projectReal = fs.realpathSync(projectDir);
  const targetReal = resolveForContainment(target);
  const relative = path.relative(projectReal, targetReal);
  if (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(
      `${label} escapes the temporary project copy: ${target} ` +
        `(resolves to ${targetReal}, outside ${projectReal})`
    );
  }
}

// The harness copies a project into a temp directory and then writes sample
// assets/Screen2 files into it. fs.cpSync preserves symlinks, so a symlink in
// the copied tree (including a dangling one) could redirect those writes
// outside the temp copy. Reject every symlink in the copy before any write.
function assertNoSymlinks(rootDir) {
  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) {
      throw new Error(
        `The temporary project copy contains a symbolic link, which the harness refuses to follow: ${current}`
      );
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current)) {
        stack.push(path.join(current, entry));
      }
    }
  }
}

function findProjectLayout(projectDir) {
  const propsPath = path.join(projectDir, 'youngandroidproject', 'project.properties');
  const props = fs.existsSync(propsPath) ? parseSimpleProperties(propsPath) : {};
  const main = props.main;
  if (!main || !main.includes('.')) {
    throw new Error(
      `Cannot determine the main screen from ${propsPath} (expected main=<package>.<Screen>)`
    );
  }
  const lastDot = main.lastIndexOf('.');
  const packagePrefix = main.slice(0, lastDot);
  const mainScreen = main.slice(lastDot + 1);
  const sourceDir = path.resolve(path.dirname(propsPath), props.source || '../src');
  const assetsDir = path.resolve(path.dirname(propsPath), props.assets || '../assets');
  assertInsideProject(
    projectDir,
    sourceDir,
    'source directory (project.properties source)'
  );
  assertInsideProject(
    projectDir,
    assetsDir,
    'assets directory (project.properties assets)'
  );
  const screen = findScreenFiles(sourceDir, mainScreen);
  if (!screen) {
    throw new Error(`Main screen ${mainScreen} was not found under ${sourceDir}`);
  }
  assertInsideProject(projectDir, screen.scmPath, 'main .scm');
  assertInsideProject(projectDir, screen.bkyPath, 'main .bky');
  return {
    main,
    packagePrefix,
    mainScreen,
    sourceDir,
    assetsDir,
    scmPath: screen.scmPath,
    bkyPath: screen.bkyPath,
    projectId: props.name || packagePrefix,
  };
}

function findMatchingStatementClose(xml, fromIndex) {
  const open = xml.indexOf('<statement', fromIndex);
  if (open === -1) {
    return -1;
  }
  const token = /<statement\b|<\/statement>/g;
  token.lastIndex = open;
  let depth = 0;
  let match;
  while ((match = token.exec(xml))) {
    if (match[0] === '</statement>') {
      depth--;
      if (depth === 0) {
        return match.index;
      }
    } else {
      depth++;
    }
  }
  return -1;
}

function insertButtonHandlerBlock(bkyXml, blockXml) {
  const buttonIndex = bkyXml.indexOf('<block type="Button1_Click"');
  if (buttonIndex === -1) {
    throw new Error(
      'The offline mock harness is sample-project-shaped: it expects a Button1_Click handler ' +
        'in the project .bky so it can add navigation blocks. Use --project examples/sample-project ' +
        'for the mock flow, or --real/--companion-url for another project.'
    );
  }
  const closeIndex = findMatchingStatementClose(bkyXml, buttonIndex);
  if (closeIndex === -1) {
    throw new Error('Button1_Click has no DO statement to extend with a navigation block');
  }
  const lineStart = bkyXml.lastIndexOf('\n', closeIndex) + 1;
  const indentMatch = /^[ \t]*/.exec(bkyXml.slice(lineStart, closeIndex));
  const indent = indentMatch ? indentMatch[0] : '';
  const innerIndent = `${indent}  `;
  const rendered = blockXml
    .trim()
    .split('\n')
    .map((line) => `${innerIndent}${line}`)
    .join('\n');
  return `${bkyXml.slice(0, lineStart)}${rendered}\n${bkyXml.slice(lineStart)}`;
}

const OPEN_SCREEN_BLOCK = [
  '<block type="controls_openAnotherScreen" x="-26" y="160">',
  '  <value name="SCREEN">',
  '    <block type="text" x="-26" y="200">',
  '      <field name="TEXT">Screen2</field>',
  '    </block>',
  '  </value>',
  '</block>',
].join('\n');

const CLOSE_SCREEN_BLOCK = '<block type="controls_closeScreen" x="-26" y="160"></block>';

/**
 * Copy the project to a temp directory, add sample assets and Screen2, and add
 * Button1 navigation blocks (open Screen2 on Screen1, close Screen2 on Screen2)
 * so the real-device operator can exercise pushScreen/popScreen by tapping the
 * UI. The repository's example project is never modified.
 */
function prepareProjectCopy(projectSource) {
  const source = path.resolve(projectSource);
  if (!fs.existsSync(source)) {
    throw new Error(`Project directory not found: ${projectSource}`);
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-preview-verify-'));
  try {
    const project = path.join(root, 'project');
    fs.cpSync(source, project, { recursive: true });
    assertNoSymlinks(project);
    const layout = findProjectLayout(project);
    if (layout.mainScreen !== 'Screen1') {
      throw new Error(
        `The offline mock harness is sample-project-shaped: it expects the main screen to be named ` +
          `Screen1, but ${projectSource} declares ${layout.mainScreen}. Use ` +
          `--project examples/sample-project for the mock flow, or --real/--companion-url for ` +
          `another project.`
      );
    }
    const screenDir = path.dirname(layout.scmPath);
    const screen2ScmPath = path.join(screenDir, 'Screen2.scm');
    const screen2BkyPath = path.join(screenDir, 'Screen2.bky');
    assertInsideProject(project, screen2ScmPath, 'generated Screen2.scm');
    assertInsideProject(project, screen2BkyPath, 'generated Screen2.bky');
    fs.mkdirSync(path.join(layout.assetsDir, 'media'), { recursive: true });
    fs.writeFileSync(path.join(layout.assetsDir, 'hello.txt'), 'hello');
    fs.writeFileSync(path.join(layout.assetsDir, 'media', 'note.txt'), 'nested asset');

    const scm = fs.readFileSync(layout.scmPath, 'utf8');
    if (!scm.includes('"$Name":"Screen1"')) {
      throw new Error(
        'The offline mock harness is sample-project-shaped: it expects the main .scm to contain ' +
          '"$Name":"Screen1". Use --project examples/sample-project for the mock flow, or ' +
          '--real/--companion-url for another project.'
      );
    }
    fs.writeFileSync(
      screen2ScmPath,
      scm.replace('"$Name":"Screen1"', '"$Name":"Screen2"')
    );
    const screen1Bky = fs.readFileSync(layout.bkyPath, 'utf8');
    fs.writeFileSync(
      layout.bkyPath,
      insertButtonHandlerBlock(screen1Bky, OPEN_SCREEN_BLOCK)
    );
    fs.writeFileSync(
      screen2BkyPath,
      insertButtonHandlerBlock(screen1Bky, CLOSE_SCREEN_BLOCK)
    );

    return {
      root,
      project,
      ...layout,
      screen2ScmPath,
      screen2BkyPath,
    };
  } catch (err) {
    fs.rmSync(root, { recursive: true, force: true });
    throw err;
  }
}

function snapshotState(bridge) {
  if (!bridge) {
    return null;
  }
  const state = typeof bridge.getState === 'function' ? bridge.getState() : bridge.state;
  return {
    port: bridge.port,
    screen: state.screen,
    revision: state.revision,
    screens: state.screens,
    generationError: state.generationError,
    lastPush: state.lastPush,
    companion: state.companion,
  };
}

function summarizeMock(state) {
  return {
    secure: state.secure,
    holdValuesMs: state.holdValuesMs,
    maxSessions: state.maxSessions,
    maxValues: state.maxValues,
    versions: state.versions,
    posts: state.posts.length,
    postSeqs: state.posts.map((post) => post.seq),
    puts: state.puts.map((entry) => entry.filename),
    assets: [...state.assets.keys()],
    valuesRequests: state.valuesRequests,
    valuesAborted: state.valuesAborted,
    valuesRejected: state.valuesRejected,
    valuesTimedOut: state.valuesTimedOut,
    activeValues: state.activeValues,
    maxActiveValues: state.maxActiveValues,
    activeSessions: state.activeSessions,
    maxActiveSessions: state.maxActiveSessions,
    rejectedSessions: state.rejectedSessions,
    macErrors: state.macErrors,
    seqErrors: state.seqErrors,
    protocolErrors: state.protocolErrors,
  };
}

function makeChecker(checks) {
  return function check(name, condition, detail) {
    const ok = Boolean(condition);
    const entry = { name, ok };
    if (detail !== undefined) {
      entry.detail = detail;
    }
    checks.push(entry);
    if (!ok) {
      throw new Error(
        `Check failed: ${name}${detail === undefined ? '' : ` (${String(detail)})`}`
      );
    }
    return entry;
  };
}

async function runMock(options, ctx, evidence) {
  const { check, logs } = ctx;
  const secure = !options.legacy;
  const hmacKey = options.hmacKey;
  const temp = prepareProjectCopy(options.project);
  let mock = null;
  let bridge = null;
  try {
    mock = await startMockCompanion({
      hmacKey,
      secure,
      holdValuesMs: options.holdMs,
      maxSessions: options.maxSessions,
      maxValues: options.maxValues,
    });
    bridge = createPreviewBridge({
      scmPath: temp.scmPath,
      bkyPath: temp.bkyPath,
      packageName: temp.main,
      assetsDir: temp.assetsDir,
      projectId: temp.projectId,
      port: 0,
      companionUrl: mock.url,
      hmacKey,
      watch: false,
      log: (message) => {
        logs.push(message);
        if (options.verbose) {
          process.stderr.write(`[bridge] ${message}\n`);
        }
      },
    });

    await bridge.start();

    // 1. Connect
    await waitFor(
      () =>
        mock.state.posts.length >= 1 &&
        bridge.state.companion &&
        bridge.state.companion.connected === true,
      { timeoutMs: options.stepTimeoutMs, label: 'initial Companion connect + push' }
    );
    check('connect: /_getversion called', mock.state.versions >= 1, `versions=${mock.state.versions}`);
    check('connect: Companion connected', bridge.state.companion.connected === true);
    check(
      'connect: Companion version recorded',
      bridge.state.companion.version === '2.81',
      `version=${bridge.state.companion.version}`
    );
    check(
      'connect: initial push ok at revision 1',
      bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        bridge.state.lastPush.revision === 1,
      JSON.stringify(bridge.state.lastPush)
    );
    check(
      'connect: initial state is Screen1 revision 1',
      bridge.state.screen === 'Screen1' && bridge.state.revision === 1,
      `screen=${bridge.state.screen} revision=${bridge.state.revision}`
    );
    check(
      'connect: HMAC and seq accepted',
      mock.state.macErrors.length === 0 && mock.state.seqErrors.length === 0,
      JSON.stringify({ macErrors: mock.state.macErrors, seqErrors: mock.state.seqErrors })
    );
    await waitFor(() => mock.state.puts.length >= 2, {
      timeoutMs: options.stepTimeoutMs,
      label: 'initial asset uploads',
    });
    check(
      'connect: assets uploaded over PUT',
      mock.state.assets.get('hello.txt') &&
        mock.state.assets.get('hello.txt').toString() === 'hello' &&
        mock.state.assets.get('media/note.txt') &&
        mock.state.assets.get('media/note.txt').toString() === 'nested asset',
      [...mock.state.assets.keys()].join(',')
    );
    check(
      'connect: no generation error',
      bridge.state.generationError === null,
      bridge.state.generationError || ''
    );

    // 2. Button event (Companion reports a log value from the button tap)
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'blocked /_values poll before button event',
    });
    mock.emitValues([{ type: 'log', level: 'log', item: 'Button1 clicked' }]);
    await waitFor(
      () =>
        bridge.state.companion.pollHealthy === true &&
        Boolean(bridge.state.companion.lastEventAt) &&
        logs.some((line) => line === '[companion log] Button1 clicked'),
      { timeoutMs: options.stepTimeoutMs, label: 'button event processed with healthy poll' }
    );
    check(
      'button event: bridge logged "[companion log] Button1 clicked"',
      logs.some((line) => line === '[companion log] Button1 clicked')
    );
    check(
      'button event: pollHealthy true with timestamps',
      bridge.state.companion.pollHealthy === true &&
        Boolean(bridge.state.companion.lastPollAt) &&
        Boolean(bridge.state.companion.lastEventAt),
      JSON.stringify(bridge.state.companion)
    );
    check(
      'button event: connected stays true',
      bridge.state.companion.connected === true
    );
    check(
      'button event: /_values polls did not overlap',
      mock.state.maxActiveValues === 1,
      `maxActiveValues=${mock.state.maxActiveValues}`
    );

    // 3. Screen switch driven by a Companion pushScreen value
    const postsBeforeSwitch = mock.state.posts.length;
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'blocked /_values poll before pushScreen',
    });
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(
      () =>
        bridge.state.screen === 'Screen2' &&
        bridge.state.revision === 2 &&
        mock.state.posts.length > postsBeforeSwitch &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        bridge.state.lastPush.revision === 2 &&
        logs.some((line) => line.includes('[companion] pushScreen Screen2')),
      { timeoutMs: options.stepTimeoutMs, label: 'pushScreen Screen2 rebuild + push' }
    );
    check(
      'screen switch: pushScreen Screen2 logged',
      logs.some((line) => line.includes('[companion] pushScreen Screen2'))
    );
    check(
      'screen switch: state moved to Screen2 revision 2',
      bridge.state.screen === 'Screen2' && bridge.state.revision === 2,
      `screen=${bridge.state.screen} revision=${bridge.state.revision}`
    );
    check(
      'screen switch: Screen2 YAIL pushed',
      mock.state.posts[mock.state.posts.length - 1].code.includes('Screen2') &&
        bridge.state.lastPush.ok === true
    );
    check('screen switch: no generation error', bridge.state.generationError === null);

    // 4. Subsequent event: popScreen returns to Screen1
    const postsBeforePop = mock.state.posts.length;
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'blocked /_values poll before popScreen',
    });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () =>
        bridge.state.screen === 'Screen1' &&
        bridge.state.revision === 3 &&
        mock.state.posts.length > postsBeforePop &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        logs.some((line) => line.includes('[companion] popScreen')),
      { timeoutMs: options.stepTimeoutMs, label: 'popScreen rebuild + push back to Screen1' }
    );
    check(
      'subsequent event: popScreen logged',
      logs.some((line) => line.includes('[companion] popScreen'))
    );
    check(
      'subsequent event: state returned to Screen1 revision 3',
      bridge.state.screen === 'Screen1' && bridge.state.revision === 3,
      `screen=${bridge.state.screen} revision=${bridge.state.revision}`
    );
    check(
      'subsequent event: poll still healthy after screen switches',
      bridge.state.companion.pollHealthy === true
    );
    check(
      'subsequent event: max concurrent /_values still 1',
      mock.state.maxActiveValues === 1,
      `maxActiveValues=${mock.state.maxActiveValues}`
    );

    // 5. Reconnect: force a transport failure on the next push, then reconnect
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'blocked /_values poll before forced push failure',
    });
    mock.state.failNextNewblocks = true;
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(
      () =>
        bridge.state.screen === 'Screen2' &&
        bridge.state.revision === 4 &&
        bridge.state.companion &&
        bridge.state.companion.connected === false &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === false,
      { timeoutMs: options.stepTimeoutMs, label: 'forced push failure disconnects bridge' }
    );
    check(
      'reconnect: failed push marks connected false and lastPush.ok false',
      bridge.state.companion.connected === false && bridge.state.lastPush.ok === false,
      JSON.stringify(bridge.state.companion)
    );
    check(
      'reconnect: push failure log line emitted',
      logs.some((line) => line.startsWith('push failed:'))
    );
    check(
      'reconnect: failed push still switched to Screen2 revision 4',
      bridge.state.screen === 'Screen2' && bridge.state.revision === 4,
      `screen=${bridge.state.screen} revision=${bridge.state.revision}`
    );

    const postsBeforeReconnect = mock.state.posts.length;
    const versionsBeforeReconnect = mock.state.versions;
    const reconnectResult = await bridge.connectCompanion();
    check(
      'reconnect: bridge.connectCompanion() returned true',
      reconnectResult === true,
      String(reconnectResult)
    );
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        mock.state.posts.length > postsBeforeReconnect &&
        mock.state.versions > versionsBeforeReconnect,
      { timeoutMs: options.stepTimeoutMs, label: 'reconnect sync + push' }
    );
    const lastReconnectPost = mock.state.posts[mock.state.posts.length - 1];
    if (secure) {
      check(
        'reconnect (secure/USB): /_getversion seq reset forced Invalid Seq recovery',
        mock.state.seqErrors.length === 1 &&
          logs.some((line) =>
            line.includes(
              'recovered Companion session after: Security Error: Invalid Seq'
            )
          ),
        JSON.stringify(mock.state.seqErrors)
      );
      check(
        'reconnect (secure/USB): retried push was accepted at seq 1',
        lastReconnectPost.seq === 1,
        `seq=${lastReconnectPost.seq}`
      );
    } else {
      check(
        'reconnect (legacy/LAN): sequence preserved without recovery',
        mock.state.seqErrors.length === 0 &&
          !logs.some((line) => line.includes('recovered Companion session')),
        JSON.stringify(mock.state.seqErrors)
      );
      check(
        'reconnect (legacy/LAN): reconnect push kept the session sequence',
        lastReconnectPost.seq === 4,
        `seq=${lastReconnectPost.seq} postSeqs=${mock.state.posts.map((p) => p.seq).join(',')}`
      );
    }
    check(
      'reconnect: lastPush is ok at revision 4',
      bridge.state.lastPush.ok === true && bridge.state.lastPush.revision === 4,
      JSON.stringify(bridge.state.lastPush)
    );
    check(
      'reconnect: no generation error',
      bridge.state.generationError === null,
      bridge.state.generationError || ''
    );

    // 6. Post-reconnect event: polling and screen switches still work
    const postsBeforePostReconnect = mock.state.posts.length;
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'blocked /_values poll after reconnect',
    });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () =>
        bridge.state.screen === 'Screen1' &&
        bridge.state.revision === 5 &&
        mock.state.posts.length > postsBeforePostReconnect &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true,
      { timeoutMs: options.stepTimeoutMs, label: 'post-reconnect popScreen event' }
    );
    check(
      'post-reconnect event: popScreen handled after reconnect',
      bridge.state.screen === 'Screen1' && bridge.state.revision === 5,
      `screen=${bridge.state.screen} revision=${bridge.state.revision}`
    );
    await waitFor(() => mock.state.activeValues >= 1, {
      timeoutMs: options.stepTimeoutMs,
      label: 'new /_values poll after post-reconnect event',
    });
    check(
      'post-reconnect event: polling resumed',
      bridge.state.companion.pollHealthy === true && mock.state.activeValues >= 1
    );

    // Flow-wide protocol invariants (before shutdown)
    check(
      'flow: no abandoned /_values polls before shutdown',
      mock.state.valuesAborted === 0,
      `valuesAborted=${mock.state.valuesAborted}`
    );
    check(
      'flow: no /_values rejections',
      mock.state.valuesRejected === 0,
      `valuesRejected=${mock.state.valuesRejected}`
    );
    check(
      'flow: no session pool rejections',
      mock.state.rejectedSessions === 0,
      `rejectedSessions=${mock.state.rejectedSessions}`
    );
    check(
      'flow: no MAC errors',
      mock.state.macErrors.length === 0,
      JSON.stringify(mock.state.macErrors)
    );
    check(
      'flow: no protocol errors',
      mock.state.protocolErrors.length === 0,
      JSON.stringify(mock.state.protocolErrors)
    );

    await bridge.stop();

    // 7. Shutdown: the in-flight long poll must be aborted promptly
    await waitFor(
      () => mock.state.valuesAborted >= 1 && mock.state.activeValues === 0,
      { timeoutMs: 5000, label: 'in-flight /_values poll aborted on bridge stop' }
    );
    check(
      'shutdown: in-flight /_values poll aborted',
      mock.state.valuesAborted >= 1,
      `valuesAborted=${mock.state.valuesAborted}`
    );
    check(
      'shutdown: no active /_values sessions left',
      mock.state.activeValues === 0,
      `activeValues=${mock.state.activeValues}`
    );
    check(
      'flow: max concurrent /_values stayed 1',
      mock.state.maxActiveValues === 1,
      `maxActiveValues=${mock.state.maxActiveValues}`
    );
    const putNames = mock.state.puts.map((entry) => entry.filename);
    check(
      'flow: assets uploaded exactly once (no re-upload on reconnect)',
      putNames.length === 2 && new Set(putNames).size === 2,
      putNames.join(',')
    );
    check(
      'logs: connected to Companion v2.81',
      logs.some((line) => line.startsWith('connected to Companion v2.81 at '))
    );
    check(
      'logs: pushed revision lines emitted',
      logs.some((line) => /^pushed revision \d+ to Companion \(/.test(line))
    );
  } finally {
    if (bridge) {
      evidence.bridgeState = snapshotState(bridge);
      await bridge.stop().catch(() => {});
    }
    if (mock) {
      evidence.mock = summarizeMock(mock.state);
      await mock.close().catch(() => {});
    }
    fs.rmSync(temp.root, { recursive: true, force: true });
  }
}

async function runReal(options, ctx, evidence) {
  const { check, logs } = ctx;
  const legacy = options.legacy;
  const secure = !legacy;
  const temp = prepareProjectCopy(options.project);
  let bridge = null;
  const prompt = (message) => {
    process.stderr.write(`\n[verify-preview] ${message}\n`);
  };
  const bridgeLog = (message) => {
    logs.push(message);
    process.stderr.write(`[bridge] ${message}\n`);
  };
  const pushCount = () => logs.filter((line) => line.startsWith('pushed revision ')).length;
  const pushScreenCount = () =>
    logs.filter((line) => line.includes('[companion] pushScreen Screen2')).length;
  const popCount = () => logs.filter((line) => line.includes('[companion] popScreen')).length;
  const recoveryCount = () =>
    logs.filter((line) => line.includes('recovered Companion session after:')).length;

  try {
    bridge = createPreviewBridge({
      scmPath: temp.scmPath,
      bkyPath: temp.bkyPath,
      packageName: temp.main,
      assetsDir: temp.assetsDir,
      projectId: temp.projectId,
      port: 0,
      companionUrl: options.companionUrl,
      hmacKey: options.hmacKey,
      watch: false,
      log: bridgeLog,
    });

    await bridge.start();

    prompt(
      `Real-device mode against ${options.companionUrl} ` +
        `(${legacy ? 'LAN Legacy / non-secure' : 'USB direct / secure'}).`
    );
    if (!legacy) {
      prompt(
        'USB direct setup (if not already done): adb reverse tcp:<bridgePort> tcp:<bridgePort>; ' +
          'adb forward tcp:8001 tcp:8001; launch Companion with --ez rundirect true.'
      );
    }
    prompt('Waiting for Companion /_getversion and the initial YAIL push...');
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true,
      {
        timeoutMs: Math.max(options.stepTimeoutMs, 15000),
        label: `real Companion at ${options.companionUrl} to connect and accept the initial push`,
      }
    );
    check('real connect: Companion connected', bridge.state.companion.connected === true);
    check(
      'real connect: /_getversion version recorded',
      typeof bridge.state.companion.version === 'string' &&
        bridge.state.companion.version.length > 0,
      bridge.state.companion.version
    );
    check(
      'real connect: initial push ok at revision 1',
      bridge.state.lastPush.ok === true && bridge.state.lastPush.revision === 1,
      JSON.stringify(bridge.state.lastPush)
    );
    check(
      'real connect: no generation error',
      bridge.state.generationError === null,
      bridge.state.generationError || ''
    );
    prompt('The harness sample form should be visible in the Companion.');
    await waitFor(() => bridge.state.companion.pollHealthy === true, {
      timeoutMs: Math.max(options.stepTimeoutMs, 15000),
      label: 'healthy /_values long-poll',
    });
    check('real connect: /_values poll healthy', bridge.state.companion.pollHealthy === true);

    // 1. Button tap -> Companion pushScreen Screen2
    let beforePushes = pushCount();
    let beforePushScreens = pushScreenCount();
    prompt(
      '[1/4] In the Companion, tap the "Press Me" button on Screen1 ' +
        '(the harness copy makes it open Screen2).'
    );
    await waitFor(
      () =>
        bridge.state.screen === 'Screen2' &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        pushCount() > beforePushes &&
        pushScreenCount() > beforePushScreens,
      {
        timeoutMs: options.manualTimeoutMs,
        label: 'operator tap -> pushScreen Screen2 -> Screen2 pushed',
      }
    );
    check(
      'real button event: pushScreen Screen2 received from Companion',
      pushScreenCount() > beforePushScreens
    );
    check(
      'real screen switch: bridge moved to Screen2 and pushed',
      bridge.state.screen === 'Screen2' && bridge.state.lastPush.ok === true
    );
    prompt('Screen2 should now be visible.');

    // 2. Button tap -> Companion popScreen
    beforePushes = pushCount();
    const beforePops = popCount();
    prompt(
      '[2/4] In the Companion, tap the "Press Me" button on Screen2 ' +
        '(the harness copy makes it close Screen2).'
    );
    await waitFor(
      () =>
        bridge.state.screen === 'Screen1' &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        pushCount() > beforePushes &&
        popCount() > beforePops,
      {
        timeoutMs: options.manualTimeoutMs,
        label: 'operator tap -> popScreen -> Screen1 pushed',
      }
    );
    check(
      'real subsequent event: popScreen received from Companion',
      popCount() > beforePops
    );
    check(
      'real subsequent event: bridge returned to Screen1 and pushed',
      bridge.state.screen === 'Screen1' && bridge.state.lastPush.ok === true
    );
    prompt('Screen1 should be visible again.');

    // 3. Reconnect: connectCompanion() calls /_getversion then re-pushes
    prompt(
      '[3/4] Triggering a bridge reconnect (/_getversion followed by a re-push). ' +
        'Watch the Companion reload the current form.'
    );
    beforePushes = pushCount();
    const beforeRecoveries = recoveryCount();
    const reconnectResult = await bridge.connectCompanion();
    check(
      'real reconnect: bridge.connectCompanion() returned true',
      reconnectResult === true,
      String(reconnectResult)
    );
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        pushCount() > beforePushes,
      { timeoutMs: options.stepTimeoutMs, label: 'reconnect sync + re-push' }
    );
    if (secure) {
      check(
        'real reconnect (secure/USB): Invalid Seq recovery after /_getversion reset',
        recoveryCount() > beforeRecoveries,
        'no "recovered Companion session after" log was observed; verify secure /_getversion resets seq'
      );
    } else {
      check(
        'real reconnect (LAN Legacy): no seq recovery needed',
        recoveryCount() === beforeRecoveries,
        'unexpected seq recovery; check Legacy mode and --hmac-key'
      );
    }
    await waitFor(() => bridge.state.companion.pollHealthy === true, {
      timeoutMs: Math.max(options.stepTimeoutMs, 15000),
      label: 'poll healthy after reconnect',
    });
    check('real reconnect: poll resumed healthy', bridge.state.companion.pollHealthy === true);
    check(
      'real reconnect: no generation error',
      bridge.state.generationError === null,
      bridge.state.generationError || ''
    );
    prompt('Reconnect complete. The current form should have reloaded.');

    // 4. Post-reconnect event
    beforePushes = pushCount();
    beforePushScreens = pushScreenCount();
    prompt(
      '[4/4] Tap the "Press Me" button on the device again to verify ' +
        'runtime events keep flowing after reconnect.'
    );
    await waitFor(
      () =>
        bridge.state.screen === 'Screen2' &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === true &&
        pushCount() > beforePushes &&
        pushScreenCount() > beforePushScreens,
      {
        timeoutMs: options.manualTimeoutMs,
        label: 'post-reconnect button event -> Screen2 pushed',
      }
    );
    check(
      'real post-reconnect event: button event handled and pushed',
      bridge.state.screen === 'Screen2' && bridge.state.lastPush.ok === true
    );

    check(
      'real final: connected and poll healthy',
      bridge.state.companion.connected === true &&
        bridge.state.companion.pollHealthy === true
    );
    check(
      'real final: no companion lastError',
      !bridge.state.companion.lastError,
      bridge.state.companion.lastError || ''
    );
    check(
      'real final: no generation error',
      bridge.state.generationError === null,
      bridge.state.generationError || ''
    );
    prompt('All automated and operator checks passed. Stopping the bridge.');
  } finally {
    if (bridge) {
      evidence.bridgeState = snapshotState(bridge);
      await bridge.stop().catch(() => {});
    }
    fs.rmSync(temp.root, { recursive: true, force: true });
  }
}

async function runHarness(options) {
  const startedAt = Date.now();
  const checks = [];
  const logs = [];
  const evidence = { mock: null, bridgeState: null };
  const ctx = { checks, logs, check: makeChecker(checks) };
  let error = null;
  try {
    if (options.mode === 'real') {
      await runReal(options, ctx, evidence);
    } else {
      await runMock(options, ctx, evidence);
    }
  } catch (err) {
    error = err;
  }
  const report = {
    ok: !error && checks.every((entry) => entry.ok),
    mode: options.mode,
    secure: !options.legacy,
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    project: path.resolve(options.project),
    checks,
    bridge: evidence.bridgeState ? { state: evidence.bridgeState } : null,
    logs,
  };
  if (options.mode === 'mock') {
    report.mock = evidence.mock;
  } else {
    report.companionUrl = options.companionUrl;
  }
  if (error) {
    report.error = error.message;
  }
  return { report, exitCode: report.ok ? 0 : 1 };
}

async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`verify-preview-companion: ${err.message}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return 0;
  }
  const { report, exitCode } = await runHarness(options);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return exitCode;
}

if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(
        `verify-preview-companion: ${err && err.stack ? err.stack : String(err)}\n`
      );
      process.exitCode = 1;
    }
  );
}

module.exports = {
  parseArgs,
  helpText,
  startMockCompanion,
  prepareProjectCopy,
  runHarness,
  main,
};
