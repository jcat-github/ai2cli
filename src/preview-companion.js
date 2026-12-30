'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { createYailSession } = require('./generate');
const { parseScm } = require('./scm');
const { loadExternalComponents, findProjectRootForScm } = require('./extensions');

const DEFAULT_PORT = 8000;
const COMPANION_PACKAGE = 'edu.mit.appinventor.aicompanion3';
const COMPANION_ACTIVITY = `${COMPANION_PACKAGE}/.Screen1`;
// AppInvHTTPD's /_values endpoint calls RetValManager.fetch(true), which blocks
// for up to 10 seconds. Keep the client timeout above that window so abandoned
// long-polls cannot steal queued return values or exhaust the HTTPD thread pool.
const COMPANION_VALUES_TIMEOUT_MS = 15000;
const RENDEZVOUS_BODY_LIMIT_BYTES = 64 * 1024;
const FORBIDDEN_STATE_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const WEBRTC_MODE_ERROR =
  'WebRTC selected; the local bridge needs "Use Legacy Connection" in the Companion';
const COMPACT_STATE_FIELDS = [
  'screen',
  'revision',
  'companion.connected',
  'companion.lastError',
  'companion.pollHealthy',
  'companion.lastPollAt',
  'companion.lastPollError',
  'companion.lastEventAt',
  'lastPush',
  'generationError',
];

// Upstream Blockly.ReplMgr.PROTECT_ENUM_ANDROID, sent once at the start of a session.
const PROTECT_ENUM_ANDROID =
  '(define-syntax protect-enum ' +
  '  (lambda (x) ' +
  '    (syntax-case x () ' +
  '      ((_ enum-value number-value) ' +
  '        (if (< com.google.appinventor.components.common.YaVersion:BLOCKS_LANGUAGE_VERSION 34) ' +
  "          #'number-value " +
  "          #'enum-value)))))";

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.jar': 'application/java-archive',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function sha1Hex(input) {
  return crypto.createHash('sha1').update(String(input), 'utf8').digest('hex');
}

function hmacSha1Hex(key, input) {
  return crypto.createHmac('sha1', String(key)).update(String(input), 'utf8').digest('hex');
}

function randomSessionCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += String.fromCharCode(97 + crypto.randomInt(26));
  }
  return code;
}

function stateFieldSegments(field) {
  const parts = String(field).split('.').filter(Boolean);
  if (parts.some((part) => FORBIDDEN_STATE_SEGMENTS.has(part))) {
    const err = new Error(`Invalid state field: ${field}`);
    err.statusCode = 400;
    throw err;
  }
  return parts;
}

function parseStateProjection(searchParams, options = {}) {
  const fieldsValues = searchParams.getAll('fields');
  let fields = null;
  if (fieldsValues.length > 0) {
    fields = fieldsValues
      .join(',')
      .split(',')
      .map((field) => field.trim())
      .filter(Boolean);
  } else {
    const compact = searchParams.get('compact');
    if (compact === '1' || compact === 'true') {
      fields = [...COMPACT_STATE_FIELDS];
    }
  }
  if (!fields || fields.length === 0) {
    return null;
  }
  if (options.includeSeq && !fields.includes('stateSeq')) {
    fields = ['stateSeq', ...fields];
  }
  for (const field of fields) {
    stateFieldSegments(field);
  }
  return fields;
}

function projectState(fullState, fields) {
  const projected = Object.create(null);
  for (const field of fields) {
    const parts = stateFieldSegments(field);
    if (parts.length === 0) {
      continue;
    }
    let value = fullState;
    for (const part of parts) {
      if (
        value == null ||
        typeof value !== 'object' ||
        !Object.prototype.hasOwnProperty.call(value, part)
      ) {
        value = null;
        break;
      }
      value = value[part] === undefined ? null : value[part];
    }
    let target = projected;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      if (
        !Object.prototype.hasOwnProperty.call(target, key) ||
        !target[key] ||
        typeof target[key] !== 'object'
      ) {
        target[key] = Object.create(null);
      }
      target = target[key];
    }
    target[parts[parts.length - 1]] = value;
  }
  return projected;
}

// Mirrors Blockly.ReplMgr.quoteUnicode: escape everything outside 0x20..0x7e as
// a Kawa \uXXXX escape, except newlines which are preserved.
function quoteUnicode(input) {
  if (!input) {
    return null;
  }
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const u = input.charCodeAt(i);
    if (u < 0x20 || u > 0x7e) {
      if (u === 10) {
        out += '\n';
      } else {
        out += '\\u' + u.toString(16).padStart(4, '0');
      }
    } else {
      out += input[i];
    }
  }
  return out;
}

function readBody(req, limitBytes = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const onData = (chunk) => {
      if (settled) {
        return;
      }
      size += chunk.length;
      if (size > limitBytes) {
        settled = true;
        const err = new Error('Request body too large');
        err.statusCode = 413;
        // Keep the socket alive long enough for the caller to send a 413
        // response: stop collecting data but drain the rest of the request.
        req.removeListener('data', onData);
        req.removeListener('end', onEnd);
        if (typeof req.resume === 'function') {
          req.resume();
        }
        reject(err);
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(Buffer.concat(chunks));
    };
    const onError = (err) => {
      if (settled) {
        return;
      }
      settled = true;
      reject(err);
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function listAssets(assetsDir) {
  const out = [];
  if (!assetsDir || !fs.existsSync(assetsDir)) {
    return out;
  }
  let rootStat;
  try {
    rootStat = fs.statSync(assetsDir);
  } catch (_) {
    return out;
  }
  if (!rootStat.isDirectory()) {
    return out;
  }
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(full);
          out.push({
            name: path.relative(assetsDir, full).split(path.sep).join('/'),
            fullPath: full,
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
        } catch (_) {
          // File may have disappeared during the scan; ignore it.
        }
      }
    }
  };
  walk(assetsDir);
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

function parseSimpleProperties(file) {
  const result = {};
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (_) {
    return result;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }
    const idx = trimmed.indexOf('=');
    if (idx === -1) {
      continue;
    }
    result[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return result;
}

function findProjectProperties(scmPath) {
  let dir = path.dirname(scmPath);
  for (let i = 0; i < 12; i++) {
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

function defaultAssetsDir(scmPath) {
  const propsFile = findProjectProperties(scmPath);
  if (propsFile) {
    const props = parseSimpleProperties(propsFile);
    if (props.assets) {
      return path.resolve(path.dirname(propsFile), props.assets);
    }
    return path.resolve(path.dirname(propsFile), '..', 'assets');
  }
  let dir = path.dirname(scmPath);
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, 'assets');
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        return candidate;
      }
    } catch (_) {
      // ignore
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return path.join(path.dirname(scmPath), 'assets');
}

function defaultSourceDir(scmPath) {
  const propsFile = findProjectProperties(scmPath);
  if (propsFile) {
    const props = parseSimpleProperties(propsFile);
    if (props.source) {
      return path.resolve(path.dirname(propsFile), props.source);
    }
    const standard = path.basename(path.dirname(propsFile)) === 'youngandroidproject';
    return path.resolve(path.dirname(propsFile), standard ? '../src' : 'src');
  }
  let dir = path.dirname(scmPath);
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, 'src');
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        return candidate;
      }
    } catch (_) {
      // ignore
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function listProjectScreens(sourceDir) {
  const screens = [];
  if (!sourceDir || !fs.existsSync(sourceDir)) {
    return screens;
  }
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.scm$/i.test(entry.name)) {
        const name = path.basename(entry.name, path.extname(entry.name));
        if (!screens.some((item) => item.name === name)) {
          screens.push({
            name,
            scmPath: full,
            bkyPath: full.replace(/\.scm$/i, '.bky'),
          });
        }
      }
    }
  };
  walk(sourceDir);
  screens.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return screens;
}

function findScreenFiles(sourceDir, screenName) {
  if (typeof screenName !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(screenName)) {
    return null;
  }
  const matches = listProjectScreens(sourceDir).filter((screen) => screen.name === screenName);
  return matches.length === 1 ? matches[0] : null;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000, externalSignal = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

async function getCompanionVersion(baseUrl, timeoutMs = 3000, signal = null) {
  const res = await fetchWithTimeout(
    `${baseUrl.replace(/\/+$/, '')}/_getversion`,
    {},
    timeoutMs,
    signal
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Companion /_getversion returned HTTP ${res.status}`);
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    throw new Error('Companion /_getversion returned invalid JSON');
  }
  if (!json || typeof json !== 'object') {
    throw new Error('Companion /_getversion returned an unexpected payload');
  }
  return json;
}

async function putAsset(baseUrl, relativeName, bytes, timeoutMs = 10000, signal = null) {
  const url = `${baseUrl.replace(/\/+$/, '')}/?filename=${encodeURIComponent(relativeName)}`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
    },
    timeoutMs,
    signal
  );
  const text = await res.text();
  if (!res.ok || text.trim() !== 'OK') {
    throw new Error(`Asset upload failed for ${relativeName}: HTTP ${res.status} ${text.trim()}`);
  }
}

function extensionResponseOk(text) {
  const trimmed = String(text || '').trim();
  if (trimmed === 'OK') {
    return true;
  }
  try {
    const json = JSON.parse(trimmed);
    return Boolean(json && (json.status === 'OK' || json.ok === true));
  } catch (_) {
    return false;
  }
}

/**
 * Ask the Companion to load external components. The bridge sends the
 * comma-separated extension type list requested by the local CLI contract
 * first; AppInvHTTPD's processLoadExtensionsRequest expects a JSON array of
 * extension package names, so if the Companion rejects the comma form we retry
 * with the upstream JSON array encoding of the package names.
 */
async function loadCompanionExtensions(
  baseUrl,
  extensionNames,
  { fallbackNames = extensionNames, timeoutMs = 8000, signal = null } = {}
) {
  const base = baseUrl.replace(/\/+$/, '');
  const names = Array.isArray(extensionNames) ? extensionNames.filter(Boolean) : [];
  if (names.length === 0) {
    return;
  }
  const attempt = async (value) => {
    const url = `${base}/_extensions?extensions=${encodeURIComponent(value)}`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, timeoutMs, signal);
    const text = await res.text();
    return { ok: res.ok && extensionResponseOk(text), status: res.status, text: text.trim() };
  };
  const result = await attempt(names.join(','));
  if (result.ok) {
    return;
  }
  const fallback = await attempt(
    JSON.stringify(
      Array.isArray(fallbackNames) && fallbackNames.length > 0 ? fallbackNames : names
    )
  );
  if (fallback.ok) {
    return;
  }
  throw new Error(
    `Companion /_extensions failed for ${names.join(',')}: ` +
      `HTTP ${fallback.status} ${fallback.text || result.text || 'no response'}`
  );
}

async function postNewblocks(baseUrl, params, timeoutMs = 15000, signal = null) {
  const body = params.toString();
  const res = await fetchWithTimeout(
    `${baseUrl.replace(/\/+$/, '')}/_newblocks`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body,
    },
    timeoutMs,
    signal
  );
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    throw new Error(`Companion /_newblocks returned invalid JSON (HTTP ${res.status})`);
  }
  return json;
}

async function pollCompanionValues(
  baseUrl,
  timeoutMs = COMPANION_VALUES_TIMEOUT_MS,
  signal = null
) {
  const res = await fetchWithTimeout(
    `${baseUrl.replace(/\/+$/, '')}/_values`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: 'IGNORED=STUFF',
    },
    timeoutMs,
    signal
  );
  if (!res.ok) {
    throw new Error(`Companion /_values returned HTTP ${res.status}`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error('Companion /_values returned invalid JSON');
  }
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: options.timeout || 15000,
  });
  return result;
}

/**
 * Configure USB port mappings and launch the Companion in direct mode.
 * Mirrors aiStarter.py's replstart flow:
 *   adb forward tcp:8001 tcp:8001
 *   adb shell am start ... --ez rundirect true
 * plus adb reverse so the phone can reach the bridge server on host loopback.
 */
function setupUsb(options = {}) {
  const adbPath = options.adbPath || process.env.AI2CLI_ADB || 'adb';
  const port = Number(options.port);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('USB setup requires a concrete bridge port');
  }
  const manualSteps = [
    'Manual USB connection steps:',
    '  1. Install Android platform-tools (adb) and enable USB debugging on the phone.',
    '  2. Connect the phone and confirm it is listed: adb devices',
    `  3. Run: adb reverse tcp:${port} tcp:${port}`,
    '  4. Run: adb forward tcp:8001 tcp:8001',
    `  5. Run: adb shell am start -a android.intent.action.VIEW -n ${COMPANION_ACTIVITY} --ez rundirect true`,
    '  6. Make sure the MIT AI2 Companion app is installed on the phone.',
  ].join('\n');

  const version = runCommand(adbPath, ['version'], { timeout: 10000 });
  if (version.error) {
    const isMissing = version.error.code === 'ENOENT';
    throw new Error(
      (isMissing
        ? `adb was not found (tried "${adbPath}").`
        : `Unable to run adb ("${adbPath}"): ${version.error.message}`) +
        '\nInstall Android platform-tools or set AI2CLI_ADB=/path/to/adb.\n' +
        manualSteps
    );
  }
  if (version.status !== 0) {
    throw new Error(
      `adb version failed: ${(version.stderr || version.stdout || '').trim()}\n${manualSteps}`
    );
  }

  const devicesResult = runCommand(adbPath, ['devices'], { timeout: 10000 });
  if (devicesResult.status !== 0) {
    throw new Error(
      `adb devices failed: ${(devicesResult.stderr || devicesResult.stdout || '').trim()}\n` +
        manualSteps
    );
  }
  const serials = [];
  for (const line of (devicesResult.stdout || '').split(/\r?\n/).slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2 && parts[1] === 'device') {
      serials.push(parts[0]);
    }
  }
  if (serials.length === 0) {
    throw new Error(
      'No ADB device is connected or authorized (adb devices shows no "device").\n' + manualSteps
    );
  }
  let serial = options.device;
  if (serial) {
    if (!serials.includes(serial)) {
      throw new Error(
        `ADB device "${serial}" not found. Connected devices: ${serials.join(', ')}\n` +
          manualSteps
      );
    }
  } else if (serials.length === 1) {
    serial = serials[0];
  } else {
    throw new Error(
      `Multiple ADB devices connected (${serials.join(', ')}). Pass --device <serial>.\n` +
        manualSteps
    );
  }

  const run = (args, label) => {
    const res = runCommand(adbPath, ['-s', serial, ...args], { timeout: 20000 });
    if (res.error || res.status !== 0) {
      const detail = res.error
        ? res.error.message
        : (res.stderr || res.stdout || '').trim();
      throw new Error(`adb ${label} failed: ${detail}\n${manualSteps}`);
    }
    return res.stdout || '';
  };

  run(['reverse', `tcp:${port}`, `tcp:${port}`], 'reverse');
  run(['forward', 'tcp:8001', 'tcp:8001'], 'forward');
  // Start from a clean Companion process so direct mode always restarts AppInvHTTPD
  // with the HMAC key "emulator" and a fresh sequence counter.
  const forceStop = runCommand(
    adbPath,
    ['-s', serial, 'shell', 'am', 'force-stop', COMPANION_PACKAGE],
    { timeout: 10000 }
  );
  if (forceStop.status !== 0) {
    // Best effort only; am start below still reports a usable failure.
  }
  const startOutput = run(
    [
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-n',
      COMPANION_ACTIVITY,
      '--ez',
      'rundirect',
      'true',
    ],
    'am start'
  );
  if (/Error:/i.test(startOutput)) {
    throw new Error(
      `Launching the Companion failed: ${startOutput.trim()}\n` +
        `Install MIT AI2 Companion (${COMPANION_PACKAGE}) on the device.\n${manualSteps}`
    );
  }

  return {
    serial,
    adbPath,
    bridgePort: port,
    reverse: { phonePort: port, hostPort: port },
    forward: { hostPort: 8001, phonePort: 8001 },
    companionUrl: 'http://127.0.0.1:8001',
    hmacKey: 'emulator',
    startOutput: startOutput.trim(),
  };
}

function cleanupUsb(usbInfo) {
  if (!usbInfo || !usbInfo.serial) {
    return;
  }
  const adbPath = usbInfo.adbPath || process.env.AI2CLI_ADB || 'adb';
  const run = (args) => {
    try {
      runCommand(adbPath, ['-s', usbInfo.serial, ...args], { timeout: 10000 });
    } catch (_) {
      // Best effort cleanup only.
    }
  };
  run(['reverse', '--remove', `tcp:${usbInfo.bridgePort}`]);
  run(['forward', '--remove', 'tcp:8001']);
}

class PreviewBridge {
  constructor(options = {}) {
    if (!options.scmPath || !options.bkyPath || !options.packageName) {
      throw new Error('createPreviewBridge requires scmPath, bkyPath, and packageName');
    }
    this.scmPath = path.resolve(options.scmPath);
    this.bkyPath = path.resolve(options.bkyPath);
    this.packageName = options.packageName;
    this.screen = options.screen || path.basename(this.scmPath, path.extname(this.scmPath));
    this.mainScreenName = options.mainScreenName || this.screen;
    const lastDot = this.packageName.lastIndexOf('.');
    this.packagePrefix =
      options.packagePrefix || (lastDot > 0 ? this.packageName.slice(0, lastDot) : this.packageName);
    this.projectRoot = options.projectRoot
      ? path.resolve(options.projectRoot)
      : findProjectRootForScm(this.scmPath);
    this.sourceDir = options.sourceDir
      ? path.resolve(options.sourceDir)
      : defaultSourceDir(this.scmPath);
    this.runtime = options.runtime || 'auto';
    this.verbose = Boolean(options.verbose);
    this.log = typeof options.log === 'function' ? options.log : (msg) => console.log(msg);
    this.lan = Boolean(options.lan);
    this.host = options.host || (this.lan ? '0.0.0.0' : '127.0.0.1');
    this.requestedPort = options.port === undefined ? DEFAULT_PORT : Number(options.port);
    if (!Number.isInteger(this.requestedPort) || this.requestedPort < 0 || this.requestedPort > 65535) {
      throw new Error(`Invalid port: ${options.port}`);
    }
    this.sessionCode = options.sessionCode || randomSessionCode();
    this.expectedRendezvousKey = sha1Hex(this.sessionCode);
    this.pushEnabled = options.push !== false;
    this.watchEnabled = options.watch !== false;
    this.debounceMs = options.debounceMs === undefined ? 150 : options.debounceMs;
    this.assetsDir = options.assetsDir ? path.resolve(options.assetsDir) : defaultAssetsDir(this.scmPath);
    this.projectId = options.projectId || this.packageName;
    this.companionUrl = options.companionUrl ? String(options.companionUrl).replace(/\/+$/, '') : null;
    this.defaultHmacKey =
      options.hmacKey || (this.lan ? this.sessionCode : 'emulator');
    this.usbOptions = options.usb || null;
    this.usb = null;
    this.companion = null;
    this.registrations = new Map();
    this.assets = [];
    this.yail = '';
    this.server = null;
    this.port = null;
    this._watchers = [];
    this._assetWatcher = null;
    this._sseClients = new Map();
    this._pollWaiters = new Set();
    this._pushChain = Promise.resolve();
    this._buildChain = null;
    this._buildPending = false;
    this._debounceTimer = null;
    this._retryTimer = null;
    this._retryCompanion = null;
    this._pollTimer = null;
    this._heartbeatTimer = null;
    this._stopped = false;
    this._stopPromise = null;
    this._pollGeneration = 0;
    this._pollActive = 0;
    this._pollCompanion = null;
    this._pollAbortController = null;
    this._pushAbortController = null;
    this._pushRetryAttempts = 0;
    this._yailSession = null;
    this._screenHistory = [];
    this._pendingAi2Changes = new Set();
    this._generatedFileMtimes = new Map();
    this._generatedSuppressUntil = 0;
    this._compileInProgress = false;
    this._companionSwitchChain = Promise.resolve();
    this._screenSwitchChain = Promise.resolve();
    this.externalInfo = { components: [], packages: [], errors: [] };
    this.externalComponents = [];
    this.externalPackages = [];

    this.state = {
      ok: true,
      stateSeq: 0,
      revision: 0,
      generatedAt: null,
      generationError: null,
      formName: null,
      screen: this.screen,
      screens: listProjectScreens(this.sourceDir).map((screen) => screen.name),
      packageName: this.packageName,
      yaVersion: null,
      yailBytes: 0,
      yailSha256: null,
      runtime: null,
      runtimeFallbackReason: null,
      assets: [],
      server: { host: this.host, port: null, lan: this.lan },
      companion: null,
      companionRegistration: null,
      lastPush: null,
      externalComponents: [],
      watcher: {
        enabled: this.watchEnabled,
        scmPath: this.scmPath,
        bkyPath: this.bkyPath,
        sourceDir: this.sourceDir,
        screen: this.screen,
        assetsDir: this.assetsDir,
      },
      usb: null,
    };
    this._refreshExternalComponents();
  }

  _refreshExternalComponents() {
    const projectRoot =
      this.projectRoot ||
      (this.assetsDir ? path.dirname(path.dirname(this.assetsDir)) : null);
    if (!projectRoot) {
      return;
    }
    try {
      const info = loadExternalComponents(projectRoot, { assetsDir: this.assetsDir });
      this.externalInfo = info;
      this.externalComponents = info.components || [];
      this.externalPackages = (info.packages || []).map((pkg) => pkg.name);
      if (this.state) {
        this.state.externalComponents = this.externalComponents.map((component) => ({
          name: component.name,
          type: component.type,
          version: component.version,
          package: component.packageDir || component.packageName || null,
        }));
      }
      if (info.errors.length > 0) {
        for (const error of info.errors) {
          this._log(`extension warning: ${error}`);
        }
      }
    } catch (err) {
      this._log(`extension discovery failed: ${err && err.message ? err.message : String(err)}`);
    }
  }

  _log(message) {
    this.log(message);
  }

  get url() {
    const displayHost = this.host === '0.0.0.0' ? '127.0.0.1' : this.host;
    return `http://${displayHost}:${this.port}`;
  }

  getState() {
    const state = this.state;
    return {
      ...state,
      companion: this._companionState(this.companion),
    };
  }

  _companionState(companion) {
    if (!companion) {
      return null;
    }
    return {
      url: companion.url,
      connected: Boolean(companion.connected),
      version: companion.version || null,
      fqcn: companion.fqcn === undefined ? null : companion.fqcn,
      seq: companion.seq || null,
      lastError: companion.lastError || null,
      pollHealthy:
        companion.pollHealthy === undefined || companion.pollHealthy === null
          ? null
          : Boolean(companion.pollHealthy),
      lastPollAt: companion.lastPollAt || null,
      lastPollError: companion.lastPollError || null,
      lastEventAt: companion.lastEventAt || null,
      lastRecoveryReason: companion.lastRecoveryReason || null,
    };
  }

  _refreshPollState(companion, changed) {
    if (!this.companion || this.companion !== companion) {
      return;
    }
    this.state.companion = this._companionState(companion);
    if (changed) {
      this.state.stateSeq++;
      this._notify();
    }
  }

  getProjectedState(projection) {
    const state = this.getState();
    return projection ? projectState(state, projection) : state;
  }

  async _doBuild() {
    if (this._stopped) {
      throw new Error('Bridge has been stopped');
    }
    if (!this._yailSession) {
      this._yailSession = createYailSession({
        runtime: this.runtime,
        verbose: this.verbose,
      });
    }
    return this._yailSession.generate({
      scmPath: this.scmPath,
      bkyPath: this.bkyPath,
      packageName: this.packageName,
      forRepl: true,
    });
  }

  _closeYailSession() {
    if (this._yailSession) {
      try {
        this._yailSession.close();
      } catch (_) {
        // Best-effort runtime cleanup.
      }
      this._yailSession = null;
    }
  }

  async _rebuildInternal(isInitial) {
    if (this._stopped) {
      return false;
    }
    this._refreshExternalComponents();
    let result;
    try {
      await this._compilePendingAi2Changes();
      if (this._stopped) {
        return false;
      }
      result = await this._doBuild();
      if (this._stopped) {
        return false;
      }
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      if (this._stopped) {
        return false;
      }
      this.state.ok = false;
      this.state.generationError = message;
      this.state.stateSeq++;
      this._notify();
      if (isInitial) {
        throw err;
      }
      this._log(`rebuild failed: ${message}`);
      return false;
    }
    this.yail = result.code;
    this.state.ok = true;
    this.state.generationError = null;
    this.state.revision++;
    this.state.generatedAt = new Date().toISOString();
    this.state.formName = result.formName;
    this.state.yailBytes = Buffer.byteLength(result.code);
    this.state.yailSha256 = crypto.createHash('sha256').update(result.code).digest('hex');
    this.state.runtime = result.runtime;
    this.state.runtimeFallbackReason = result.fallbackReason || null;
    this.state.components = {
      count: result.components ? result.components.length : 0,
    };
    this.state.blockCount = result.blockCount;
    try {
      const parsed = parseScm(fs.readFileSync(this.scmPath, 'utf8'));
      this.state.yaVersion = parsed.formObject.YaVersion || null;
      this.state.formName = parsed.formName || this.state.formName;
    } catch (_) {
      // generateYail already validated the .scm; this is only metadata enrichment.
    }
    this.state.screen = this.screen;
    this.state.screens = listProjectScreens(this.sourceDir).map((screen) => screen.name);
    this.state.packageName = this.packageName;
    this.state.watcher = {
      ...this.state.watcher,
      scmPath: this.scmPath,
      bkyPath: this.bkyPath,
      sourceDir: this.sourceDir,
      screen: this.screen,
      assetsDir: this.assetsDir,
    };
    if (this.watchEnabled) {
      this._attachAssetWatcher();
    }
    this.assets = listAssets(this.assetsDir);
    this.state.assets = this.assets.map((a) => ({ name: a.name, size: a.size, mtimeMs: a.mtimeMs }));
    this.state.stateSeq++;
    this._notify();
    this._log(
      `revision ${this.state.revision} [${this.screen}]: ${this.state.yailBytes} bytes YAIL, ` +
        `${this.assets.length} asset(s)`
    );
    return true;
  }

  _snapshotGeneratedFiles() {
    const snapshot = new Map();
    if (!this.sourceDir) {
      return snapshot;
    }
    const walk = (dir) => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (_) {
        return;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && /\.(scm|bky)$/i.test(entry.name)) {
          try {
            snapshot.set(full, fs.statSync(full).mtimeMs);
          } catch (_) {
            // File disappeared between readdir and stat; ignore it.
          }
        }
      }
    };
    walk(this.sourceDir);
    return snapshot;
  }

  _recordGeneratedWrites(before) {
    const after = this._snapshotGeneratedFiles();
    let recorded = 0;
    for (const [file, mtimeMs] of after) {
      if (before.get(file) === mtimeMs) {
        continue;
      }
      this._generatedFileMtimes.set(file, mtimeMs);
      recorded++;
    }
    if (recorded > 0) {
      this._generatedSuppressUntil = Date.now() + Math.max(1000, this.debounceMs * 4);
    }
    return recorded;
  }

  _isGeneratedSourceWrite(absPath) {
    if (!absPath || Date.now() > this._generatedSuppressUntil) {
      return false;
    }
    const resolved = path.resolve(absPath);
    const recorded = this._generatedFileMtimes.get(resolved);
    if (recorded === undefined) {
      return false;
    }
    try {
      return fs.statSync(resolved).mtimeMs === recorded;
    } catch (_) {
      return false;
    }
  }

  async _compilePendingAi2Changes() {
    if (!this._pendingAi2Changes || this._pendingAi2Changes.size === 0) {
      return false;
    }
    const changed = [...this._pendingAi2Changes];
    this._pendingAi2Changes.clear();
    if (!this.sourceDir) {
      return false;
    }
    const target = this.projectRoot || changed.find((file) => /\.ai2$/i.test(file));
    if (!target) {
      return false;
    }
    // compileTarget writes canonical .scm/.bky files. Suppress events for
    // those generated writes so one .ai2 edit yields one compile and one push.
    this._compileInProgress = true;
    const before = this._snapshotGeneratedFiles();
    try {
      const { compileTarget } = require('./dsl');
      await compileTarget(target, { runtime: this.runtime, verbose: this.verbose });
    } finally {
      this._compileInProgress = false;
      const recorded = this._recordGeneratedWrites(before);
      if (recorded > 0) {
        this._log(`compiled .ai2 change(s); suppressed ${recorded} generated file event(s)`);
      }
    }
    return true;
  }

  async rebuild() {
    if (this._stopped) {
      return false;
    }
    if (this._buildChain) {
      this._buildPending = true;
      return this._buildChain;
    }
    const run = (async () => {
      let outcome;
      do {
        if (this._stopped) {
          return false;
        }
        this._buildPending = false;
        const ok = await this._rebuildInternal(false);
        if (outcome === undefined) {
          outcome = ok;
        }
        if (this._stopped) {
          return outcome;
        }
        if (ok && this.pushEnabled && this.companion) {
          await this.schedulePush();
        }
      } while (this._buildPending && !this._stopped);
      return outcome;
    })();
    this._buildChain = run.finally(() => {
      this._buildChain = null;
    });
    return this._buildChain;
  }

  async switchScreen(screenName, options = {}) {
    if (
      typeof screenName !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_]*$/.test(screenName)
    ) {
      const err = new Error(`Invalid screen name: ${JSON.stringify(screenName)}`);
      err.statusCode = 400;
      throw err;
    }
    const run = async () => {
      const files = findScreenFiles(this.sourceDir, screenName);
      if (!files) {
        const err = new Error(`Screen not found: ${screenName}`);
        err.statusCode = 404;
        throw err;
      }
      // Never mutate the active screen while a build for the previous screen
      // is in flight: serialize against the build chain first.
      while (this._buildChain) {
        try {
          await this._buildChain;
        } catch (_) {
          // The build chain reports its own errors through state/logs.
        }
      }
      if (this._stopped) {
        return { ok: false, screen: this.screen, changed: false };
      }
      const previous = {
        screen: this.screen,
        scmPath: this.scmPath,
        bkyPath: this.bkyPath,
        packageName: this.packageName,
      };
      const changed = previous.screen !== screenName;
      if (changed) {
        if (options.skipHistory !== true) {
          this._screenHistory.push(previous);
        }
        this.screen = screenName;
        this.scmPath = path.resolve(files.scmPath);
        this.bkyPath = path.resolve(files.bkyPath);
        this.packageName = this.packagePrefix
          ? `${this.packagePrefix}.${screenName}`
          : this.packageName;
        this.state.screen = screenName;
        this.state.packageName = this.packageName;
        this.state.watcher = {
          ...this.state.watcher,
          scmPath: this.scmPath,
          bkyPath: this.bkyPath,
          screen: screenName,
        };
        this._refreshExternalComponents();
        this._log(`switching screen to ${screenName}`);
        const ok = await this.rebuild();
        return { ok, screen: screenName, changed: true };
      }
      if (options.force === true) {
        const ok = await this.rebuild();
        return { ok, screen: screenName, changed: false };
      }
      return { ok: this.state.ok, screen: screenName, changed: false };
    };
    const operation = this._screenSwitchChain.then(run, run);
    this._screenSwitchChain = operation.catch(() => {});
    return operation;
  }

  _enqueueCompanionScreenSwitch(screenName, { pop = false } = {}) {
    const run = async () => {
      if (this._stopped) {
        return;
      }
      if (pop) {
        const previous = this._screenHistory.pop();
        if (!previous) {
          this._log('Companion requested popScreen but there is no previous screen in history');
          return;
        }
        if (!findScreenFiles(this.sourceDir, previous.screen)) {
          this._log(`Companion popScreen target not found: ${previous.screen}`);
          return;
        }
        await this.switchScreen(previous.screen, { skipHistory: true });
        return;
      }
      if (!screenName || screenName === this.screen) {
        return;
      }
      if (!findScreenFiles(this.sourceDir, screenName)) {
        this._log(`Companion requested unknown screen: ${screenName}`);
        return;
      }
      await this.switchScreen(screenName);
    };
    this._companionSwitchChain = this._companionSwitchChain
      .then(run, run)
      .catch((err) => {
        this._log(`screen switch failed: ${err && err.message ? err.message : String(err)}`);
      });
  }

  _notify() {
    const data = this.getState();
    for (const [res, projection] of this._sseClients) {
      try {
        const payloadState = projection ? projectState(data, projection) : data;
        const payload = `event: state\ndata: ${JSON.stringify(payloadState)}\n\n`;
        res.write(payload);
      } catch (_) {
        this._sseClients.delete(res);
      }
    }
    for (const waiter of Array.from(this._pollWaiters)) {
      if (data.stateSeq > waiter.since) {
        clearTimeout(waiter.timer);
        this._pollWaiters.delete(waiter);
        try {
          waiter.resolve(data);
        } catch (_) {
          // The client may have disconnected after the waiter was selected.
        }
      }
    }
  }

  _processValues(values) {
    if (!Array.isArray(values)) {
      return;
    }
    for (const entry of values) {
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      switch (entry.type) {
        case 'log':
          this._log(`[companion ${entry.level || 'log'}] ${entry.item}`);
          break;
        case 'error':
          this._log(`[companion error] ${entry.value}`);
          break;
        case 'return':
          if (entry.status && entry.status !== 'OK') {
            this._log(
              `[companion] block ${entry.blockid === undefined ? '?' : entry.blockid} failed: ${
                entry.value
              }`
            );
          }
          break;
        case 'assetTransferFailed':
          this._log(
            `[companion] asset transfer failed: ${entry.value || '?'} ${
              entry.message ? '(' + entry.message + ')' : ''
            }`
          );
          break;
        case 'pushScreen':
          this._log(`[companion] pushScreen ${entry.screen || '?'}`);
          if (entry.screen) {
            this._enqueueCompanionScreenSwitch(entry.screen);
          }
          break;
        case 'popScreen':
          this._log('[companion] popScreen');
          this._enqueueCompanionScreenSwitch(null, { pop: true });
          break;
        case 'extensionsLoaded':
          this._log('[companion] external components loaded');
          break;
        default:
          break;
      }
    }
  }

  _setCompanion(url, hmacKey) {
    const normalizedUrl = String(url).replace(/\/+$/, '');
    if (
      this.companion &&
      this.companion.url === normalizedUrl &&
      this.companion.hmacKey === hmacKey
    ) {
      return this.companion;
    }
    if (this.companion) {
      this._stopValuePolling();
      this._clearConnectRetry();
      this._abortActivePush();
    }
    this.companion = {
      url: normalizedUrl,
      hmacKey,
      seq: 1,
      connected: false,
      macrosSent: false,
      version: null,
      fqcn: null,
      lastError: null,
      pollHealthy: null,
      lastPollAt: null,
      lastPollError: null,
      lastEventAt: null,
      lastRecoveryReason: null,
      modeMismatch: false,
      pushedAssets: new Map(),
      extensionsSignature: null,
    };
    this.state.companion = this._companionState(this.companion);
    return this.companion;
  }

  _clearConnectRetry(companion = null) {
    if (companion && this._retryCompanion !== companion) {
      return;
    }
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    this._retryCompanion = null;
  }

  _abortActivePush() {
    if (this._pushAbortController) {
      try {
        this._pushAbortController.abort();
      } catch (_) {
        // ignore
      }
    }
  }

  async _syncCompanion(companion, { reset = false, resetSeq = false, signal = null } = {}) {
    if (!companion) {
      throw new Error('No Companion target configured');
    }
    if (this._stopped || this.companion !== companion || companion.modeMismatch) {
      return null;
    }
    const version = await getCompanionVersion(companion.url, 3000, signal);
    // The target can be replaced, stopped, or switched to WebRTC while
    // /_getversion is in flight. Do not publish connection/poll state for a
    // stale target.
    if (this._stopped || this.companion !== companion || companion.modeMismatch) {
      return null;
    }
    companion.version = version.version || null;
    companion.fqcn = version.fqcn;
    companion.connected = true;
    companion.lastError = null;
    if (version.fqcn !== true) {
      this._log(
        `warning: Companion /_getversion did not report fqcn=true (got ${JSON.stringify(
          version.fqcn
        )}); fully-qualified component names may not be accepted`
      );
    }
    if (reset) {
      companion.seq = 1;
      companion.macrosSent = false;
      companion.pushedAssets.clear();
      companion.extensionsSignature = null;
    } else if (resetSeq) {
      companion.seq = 1;
      companion.macrosSent = false;
    }
    this._clearConnectRetry(companion);
    this.state.companion = this._companionState(companion);
    this.state.stateSeq++;
    this._notify();
    this._log(
      `connected to Companion v${companion.version || '?'} at ${companion.url}` +
        (version.package ? ` (${version.package})` : '')
    );
    this._startValuePolling(companion);
    return version;
  }

  _startValuePolling(companion) {
    if (
      this._stopped ||
      this.companion !== companion ||
      companion.modeMismatch ||
      !companion.connected
    ) {
      return;
    }
    const sameCompanionPolling =
      this._pollCompanion === companion &&
      (this._pollTimer || this._pollActive === this._pollGeneration);
    if (sameCompanionPolling) {
      return;
    }
    if (this._pollTimer || this._pollActive || this._pollCompanion) {
      this._stopValuePolling();
    }
    const generation = ++this._pollGeneration;
    this._pollCompanion = companion;
    const tick = async () => {
      this._pollTimer = null;
      const isCurrent = () =>
        !this._stopped &&
        generation === this._pollGeneration &&
        this._pollCompanion === companion &&
        this.companion === companion &&
        !companion.modeMismatch;
      if (!isCurrent()) {
        return;
      }
      if (!companion.connected) {
        if (companion.pollHealthy !== false) {
          companion.pollHealthy = false;
          this._refreshPollState(companion, true);
        }
        return;
      }
      this._pollActive = generation;
      const controller = new AbortController();
      this._pollAbortController = controller;
      let changed = false;
      try {
        const json = await pollCompanionValues(
          companion.url,
          COMPANION_VALUES_TIMEOUT_MS,
          controller.signal
        );
        if (
          !controller.signal.aborted &&
          !this._stopped &&
          generation === this._pollGeneration &&
          this._pollCompanion === companion &&
          this.companion === companion &&
          !companion.modeMismatch
        ) {
          const prevHealthy = companion.pollHealthy;
          const prevError = companion.lastPollError;
          const prevEventAt = companion.lastEventAt;
          companion.lastPollAt = new Date().toISOString();
          if (json && json.status === 'OK') {
            companion.pollHealthy = true;
            companion.lastPollError = null;
            if (Array.isArray(json.values) && json.values.length > 0) {
              companion.lastEventAt = new Date().toISOString();
            }
            this._processValues(json.values);
          } else {
            companion.pollHealthy = false;
            companion.lastPollError =
              json && json.message
                ? String(json.message)
                : `Companion /_values returned status ${JSON.stringify(
                    json && json.status
                  )}`;
          }
          changed =
            prevHealthy !== companion.pollHealthy ||
            prevError !== companion.lastPollError ||
            prevEventAt !== companion.lastEventAt;
        }
      } catch (err) {
        if (
          !controller.signal.aborted &&
          !this._stopped &&
          generation === this._pollGeneration &&
          this._pollCompanion === companion &&
          this.companion === companion &&
          !companion.modeMismatch
        ) {
          const prevHealthy = companion.pollHealthy;
          const prevError = companion.lastPollError;
          companion.pollHealthy = false;
          companion.lastPollAt = new Date().toISOString();
          companion.lastPollError = err && err.message ? err.message : String(err);
          changed = prevHealthy !== companion.pollHealthy || prevError !== companion.lastPollError;
        }
      } finally {
        if (this._pollAbortController === controller) {
          this._pollAbortController = null;
        }
      }
      this._refreshPollState(companion, changed);
      if (this._pollActive === generation) {
        this._pollActive = 0;
      }
      if (!isCurrent()) {
        return;
      }
      if (!companion.connected) {
        if (companion.pollHealthy !== false) {
          companion.pollHealthy = false;
          this._refreshPollState(companion, true);
        }
        return;
      }
      this._pollTimer = setTimeout(tick, 300);
      if (typeof this._pollTimer.unref === 'function') {
        this._pollTimer.unref();
      }
    };
    this._pollTimer = setTimeout(tick, 300);
    if (typeof this._pollTimer.unref === 'function') {
      this._pollTimer.unref();
    }
  }

  _stopValuePolling() {
    this._pollGeneration++;
    this._pollActive = 0;
    this._pollCompanion = null;
    if (this._pollAbortController) {
      this._pollAbortController.abort();
      this._pollAbortController = null;
    }
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
  }

  async _pushCurrent(signal = null) {
    const c = this.companion;
    if (!c) {
      return false;
    }
    const stillCurrent = () =>
      !this._stopped && this.companion === c && !c.modeMismatch;
    if (c.modeMismatch) {
      throw new Error(c.lastError || WEBRTC_MODE_ERROR);
    }
    if (!c.connected) {
      const synced = await this._syncCompanion(c, { signal });
      if (!synced || !stillCurrent()) {
        return false;
      }
    }
    if (this.yail === null || this.yail === undefined || this.yail === '') {
      return false;
    }

    let assetsPushed = 0;
    for (const asset of this.assets) {
      if (!stillCurrent()) {
        return false;
      }
      const marker = `${asset.size}:${asset.mtimeMs}`;
      if (c.pushedAssets.get(asset.name) === marker) {
        continue;
      }
      let bytes;
      try {
        bytes = fs.readFileSync(asset.fullPath);
      } catch (_) {
        continue;
      }
      await putAsset(c.url, asset.name, bytes, 10000, signal);
      if (!stillCurrent()) {
        return false;
      }
      c.pushedAssets.set(asset.name, marker);
      assetsPushed++;
    }

    if (this.externalPackages.length > 0) {
      if (!stillCurrent()) {
        return false;
      }
      const externalAssets = this.assets.filter((asset) =>
        asset.name.startsWith('external_comps/')
      );
      const signature = JSON.stringify({
        packages: this.externalPackages,
        files: externalAssets.map(
          (asset) => `${asset.name}:${asset.size}:${asset.mtimeMs}`
        ),
      });
      if (c.extensionsSignature !== signature) {
        const extensionTypes = [
          ...new Set(
            this.externalComponents
              .map((component) => component.type)
              .filter((type) => typeof type === 'string' && type.length > 0)
          ),
        ];
        await loadCompanionExtensions(
          c.url,
          extensionTypes.length > 0 ? extensionTypes : this.externalPackages,
          { fallbackNames: this.externalPackages, signal }
        );
        if (!stillCurrent()) {
          return false;
        }
        c.extensionsSignature = signature;
        this._log(
          `loaded ${this.externalPackages.length} external component package(s) on Companion`
        );
      }
    }

    let quoted = quoteUnicode(
      c.macrosSent ? this.yail : PROTECT_ENUM_ANDROID + this.yail
    );
    const attempt = async (seq) => {
      const blockid = '-1';
      const mac = hmacSha1Hex(c.hmacKey, quoted + seq + blockid);
      const params = new URLSearchParams({
        mac,
        seq: String(seq),
        code: quoted,
        blockid,
      });
      return postNewblocks(c.url, params, 20000, signal);
    };

    let seq = c.seq || 1;
    let response = await attempt(seq);
    if (!stillCurrent()) {
      return false;
    }
    if (!response || response.status !== 'OK') {
      const message =
        response && response.message ? response.message : 'Companion rejected code push';
      // A lost seq (e.g. Companion restarted) is recovered by re-syncing once
      // and resetting only the sequence/macro state, preserving assets/extensions.
      c.lastRecoveryReason = message;
      const synced = await this._syncCompanion(c, { resetSeq: true, signal });
      if (!synced || !stillCurrent()) {
        return false;
      }
      quoted = quoteUnicode(
        c.macrosSent ? this.yail : PROTECT_ENUM_ANDROID + this.yail
      );
      seq = 1;
      response = await attempt(seq);
      if (!stillCurrent()) {
        return false;
      }
      if (!response || response.status !== 'OK') {
        throw new Error(
          response && response.message ? response.message : 'Companion rejected code push'
        );
      }
      this._log(
        `recovered Companion session after: ${message} (seq reset; macro preamble resent)`
      );
    }
    // Only record that the macro preamble was sent after the Companion
    // acknowledged the push. A transport failure must retry with it.
    c.macrosSent = true;
    c.seq = seq + 1;
    this._processValues(response.values);
    this.state.companion = this._companionState(c);
    this.state.lastPush = {
      at: new Date().toISOString(),
      ok: true,
      revision: this.state.revision,
      assetsPushed,
      codeBytes: quoted.length,
      version: c.version || null,
    };
    this.state.stateSeq++;
    this._notify();
    this._log(
      `pushed revision ${this.state.revision} to Companion (${quoted.length} chars, ` +
        `${assetsPushed} asset(s))`
    );
    return true;
  }

  schedulePush() {
    if (this._stopped || !this.pushEnabled || !this.companion) {
      return Promise.resolve();
    }
    if (this.companion.modeMismatch) {
      return Promise.resolve();
    }
    const run = async () => {
      if (this._stopped || !this.companion) {
        return;
      }
      const c = this.companion;
      if (c.modeMismatch) {
        return;
      }
      const controller = new AbortController();
      this._pushAbortController = controller;
      try {
        await this._pushCurrent(controller.signal);
        if (!this._stopped && this.companion === c && !c.modeMismatch) {
          this._clearConnectRetry(c);
        }
      } catch (err) {
        const message = err && err.message ? err.message : String(err);
        c.connected = false;
        c.macrosSent = false;
        if (this._stopped) {
          return;
        }
        if (this.companion !== c) {
          c.lastError = message;
          return;
        }
        if (c.modeMismatch) {
          return;
        }
        c.lastError = message;
        c.pollHealthy = false;
        this.state.companion = this._companionState(c);
        this.state.lastPush = {
          at: new Date().toISOString(),
          ok: false,
          revision: this.state.revision,
          error: message,
        };
        this.state.stateSeq++;
        this._notify();
        this._log(`push failed: ${message}`);
        this.scheduleConnectRetry(c, 60);
      } finally {
        if (this._pushAbortController === controller) {
          this._pushAbortController = null;
        }
      }
    };
    this._pushChain = this._pushChain.then(run, run);
    return this._pushChain;
  }

  scheduleConnectRetry(companion, attempts = 60) {
    if (
      this._stopped ||
      !companion ||
      this.companion !== companion ||
      companion.modeMismatch
    ) {
      return;
    }
    if (attempts <= 0) {
      this._log('gave up waiting for Companion to become reachable');
      return;
    }
    if (this._retryTimer) {
      if (this._retryCompanion === companion) {
        return;
      }
      this._clearConnectRetry();
    }
    const timer = setTimeout(async () => {
      if (this._retryTimer !== timer) {
        return;
      }
      this._retryTimer = null;
      this._retryCompanion = null;
      if (this._stopped || this.companion !== companion || companion.modeMismatch) {
        return;
      }
      try {
        const synced = await this._syncCompanion(companion);
        if (
          !synced ||
          this._stopped ||
          this.companion !== companion ||
          companion.modeMismatch
        ) {
          return;
        }
        await this.schedulePush();
      } catch (err) {
        if (this._stopped || this.companion !== companion || companion.modeMismatch) {
          return;
        }
        const message = err && err.message ? err.message : String(err);
        companion.lastError = message;
        if (this.state.lastPush === null) {
          this._log(`waiting for Companion at ${companion.url}: ${message}`);
        }
        this.scheduleConnectRetry(companion, attempts - 1);
      }
    }, 500);
    this._retryTimer = timer;
    this._retryCompanion = companion;
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  async connectCompanion() {
    if (!this.companion) {
      return false;
    }
    if (this._stopped || this.companion.modeMismatch) {
      return false;
    }
    const c = this.companion;
    this._clearConnectRetry(c);
    try {
      const synced = await this._syncCompanion(c);
      if (!synced || this._stopped || this.companion !== c || c.modeMismatch) {
        return false;
      }
      this._clearConnectRetry(c);
      await this.schedulePush();
      return !this._stopped && this.companion === c && !c.modeMismatch;
    } catch (err) {
      if (this._stopped || this.companion !== c || c.modeMismatch) {
        return false;
      }
      const message = err && err.message ? err.message : String(err);
      c.connected = false;
      c.lastError = message;
      this.state.companion = this._companionState(c);
      this._log(`Companion not reachable at ${c.url} yet: ${message}`);
      this.scheduleConnectRetry(c, 60);
      return false;
    }
  }

  _attachAssetWatcher() {
    if (this._assetWatcher || !this.assetsDir) {
      return;
    }
    let stat;
    try {
      stat = fs.statSync(this.assetsDir);
    } catch (_) {
      return;
    }
    if (!stat.isDirectory()) {
      return;
    }
    try {
      const watcher = fs.watch(this.assetsDir, { recursive: true }, (eventType, changed) => {
        if (!changed || String(changed).indexOf('.tmp-') === -1) {
          this._triggerChange();
        }
      });
      watcher.on('error', () => {
        this._assetWatcher = null;
      });
      this._assetWatcher = watcher;
      this._watchers.push(watcher);
    } catch (_) {
      // Fallback: watch the top-level assets directory non-recursively.
      try {
        const watcher = fs.watch(this.assetsDir, () => this._triggerChange());
        watcher.on('error', () => {
          this._assetWatcher = null;
        });
        this._assetWatcher = watcher;
        this._watchers.push(watcher);
      } catch (__) {
        // ignore
      }
    }
  }

  _watchSourceTree() {
    if (!this.sourceDir) {
      return 0;
    }
    if (!this._sourceWatcherDirs) {
      this._sourceWatcherDirs = new Map();
    }
    const scan = (dir) => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (_) {
        return;
      }
      if (!this._sourceWatcherDirs.has(dir)) {
        try {
          const watcher = fs.watch(dir, (eventType, changed) => {
            const name = changed ? String(changed) : '';
            const full = name ? path.join(dir, name) : null;
            if (!name || /\.ai2$/i.test(name)) {
              if (full) {
                this._pendingAi2Changes.add(full);
              }
              this._triggerChange();
            }
            if (!name || /\.(scm|bky)$/i.test(name)) {
              if (!this._compileInProgress && !this._isGeneratedSourceWrite(full)) {
                this._triggerChange();
              }
            }
            if (!name || eventType === 'rename') {
              this._watchSourceTree();
            }
          });
          watcher.on('error', () => {
            this._sourceWatcherDirs.delete(dir);
          });
          this._watchers.push(watcher);
          this._sourceWatcherDirs.set(dir, watcher);
        } catch (_) {
          return;
        }
      }
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          scan(path.join(dir, entry.name));
        }
      }
    };
    scan(this.sourceDir);
    return this._sourceWatcherDirs.size;
  }

  _startWatcher() {
    if (!this.watchEnabled) {
      return;
    }
    const trigger = () => this._triggerChange();
    const addFileWatch = (dir, filename) => {
      try {
        const watcher = fs.watch(dir, (eventType, changed) => {
          if (!changed || changed === filename) {
            trigger();
          }
        });
        watcher.on('error', () => {});
        this._watchers.push(watcher);
      } catch (_) {
        // Directory watching may be unavailable; the other watches still work.
      }
    };
    const sourceWatcherCount = this._watchSourceTree();
    if (sourceWatcherCount === 0) {
      addFileWatch(path.dirname(this.scmPath), path.basename(this.scmPath));
      addFileWatch(path.dirname(this.bkyPath), path.basename(this.bkyPath));
    }
    this._attachAssetWatcher();

    // If the assets directory does not exist yet, watch its parent so creating
    // it later still enables asset watching and triggers a reload.
    if (this.assetsDir && !this._assetWatcher) {
      try {
        const parent = path.dirname(this.assetsDir);
        const watcher = fs.watch(parent, (eventType, changed) => {
          if (!changed || changed === path.basename(this.assetsDir)) {
            trigger();
          }
        });
        watcher.on('error', () => {});
        this._watchers.push(watcher);
      } catch (_) {
        // ignore
      }
    }
    this._log(
      sourceWatcherCount > 0
        ? `watching ${this.sourceDir} (${sourceWatcherCount} dir(s), all .ai2/.scm/.bky screens)` +
            (this._assetWatcher ? `, and ${this.assetsDir}` : '')
        : `watching ${path.basename(this.scmPath)}, ${path.basename(this.bkyPath)}` +
            (this._assetWatcher ? `, and ${this.assetsDir}` : '')
    );
  }

  _triggerChange() {
    this._attachAssetWatcher();
    this._scheduleDebouncedRebuild();
  }

  _scheduleDebouncedRebuild() {
    if (this._stopped) {
      return;
    }
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
    }
    this._debounceTimer = setTimeout(async () => {
      this._debounceTimer = null;
      if (this._stopped) {
        return;
      }
      await this.rebuild();
    }, this.debounceMs);
    if (typeof this._debounceTimer.unref === 'function') {
      this._debounceTimer.unref();
    }
  }

  _stopWatcher() {
    for (const watcher of this._watchers) {
      try {
        watcher.close();
      } catch (_) {
        // ignore
      }
    }
    this._watchers = [];
    this._assetWatcher = null;
    if (this._sourceWatcherDirs) {
      this._sourceWatcherDirs.clear();
    }
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
  }

  _isLoopback(req) {
    const addr = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  }

  _isAllowedHost(req) {
    if (this.lan) {
      return true;
    }
    const host = req.headers && req.headers.host;
    if (!host) {
      return false;
    }
    let hostname;
    try {
      hostname = new URL(`http://${host}`).hostname.toLowerCase();
    } catch (_) {
      return false;
    }
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]'
    );
  }

  _isCrossOrigin(req) {
    const origin = req.headers && req.headers.origin;
    if (!origin) {
      return false;
    }
    let originHost;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch (_) {
      return true;
    }
    const host = req.headers.host ? String(req.headers.host).toLowerCase() : '';
    return originHost !== host;
  }

  _isAuthorized(req, url, { allowRendezvousKey = null } = {}) {
    if (!this.lan || this._isLoopback(req)) {
      return true;
    }
    if (allowRendezvousKey !== null && allowRendezvousKey === this.expectedRendezvousKey) {
      return true;
    }
    const code = url.searchParams.get('code') || req.headers['x-ai2cli-code'];
    return code === this.sessionCode;
  }

  _sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  }

  _sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
    res.writeHead(status, {
      'Content-Type': contentType,
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-cache',
      ...extraHeaders,
    });
    res.end(text);
  }

  _sendMethodNotAllowed(res, req, allowed) {
    const methods = Array.isArray(allowed) ? allowed : [allowed];
    this._sendJson(res, 405, {
      error: `Method ${req.method} not allowed (expected ${methods.join(' or ')})`,
    });
  }

  _parseProjectionOrReject(res, url, options) {
    try {
      return { ok: true, projection: parseStateProjection(url.searchParams, options) };
    } catch (err) {
      if (err && err.statusCode === 400) {
        this._sendJson(res, 400, { error: err.message });
        return { ok: false, projection: null };
      }
      throw err;
    }
  }

  _serveAsset(res, req, assetPath, url) {
    if (!this._isAuthorized(req, url)) {
      this._sendJson(res, 401, { error: 'Session code required' });
      return;
    }
    if (!this.assetsDir) {
      this._sendJson(res, 404, { error: 'No assets directory' });
      return;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(assetPath);
    } catch (_) {
      this._sendJson(res, 400, { error: 'Invalid asset path' });
      return;
    }
    if (!decoded) {
      this._sendJson(res, 404, { error: 'Asset not found' });
      return;
    }
    const segments = decoded.split('/');
    if (
      decoded.includes('\0') ||
      decoded.includes('\\') ||
      path.isAbsolute(decoded) ||
      segments.some((part) => part === '' || part === '.' || part === '..')
    ) {
      this._sendJson(res, 400, { error: 'Invalid asset path' });
      return;
    }
    const root = path.resolve(this.assetsDir);
    const fullPath = path.resolve(root, decoded);
    if (fullPath !== root && !fullPath.startsWith(root + path.sep)) {
      this._sendJson(res, 403, { error: 'Asset path escapes assets directory' });
      return;
    }
    let realRoot;
    let realTarget;
    try {
      realRoot = fs.realpathSync(root);
      realTarget = fs.realpathSync(fullPath);
    } catch (_) {
      this._sendJson(res, 404, { error: 'Asset not found' });
      return;
    }
    const relativeReal = path.relative(realRoot, realTarget);
    if (
      relativeReal === '..' ||
      relativeReal.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativeReal)
    ) {
      this._sendJson(res, 403, { error: 'Asset path escapes assets directory' });
      return;
    }
    let stat;
    try {
      stat = fs.statSync(realTarget);
    } catch (_) {
      this._sendJson(res, 404, { error: 'Asset not found' });
      return;
    }
    if (!stat.isFile()) {
      this._sendJson(res, 404, { error: 'Asset not found' });
      return;
    }
    const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, {
        ETag: etag,
        'Cache-Control': 'no-cache',
      });
      res.end();
      return;
    }
    const stream = fs.createReadStream(realTarget);
    res.writeHead(200, {
      'Content-Type': contentTypeFor(fullPath),
      'Content-Length': stat.size,
      ETag: etag,
      'Cache-Control': 'no-cache',
    });
    stream.on('error', () => {
      try {
        res.destroy();
      } catch (_) {
        // ignore
      }
    });
    stream.pipe(res);
  }

  async _handleRequest(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    if (!this._isAllowedHost(req)) {
      this._sendJson(res, 403, { error: 'Host is not allowed for this bridge' });
      return;
    }
    if (this._isCrossOrigin(req)) {
      this._sendJson(res, 403, { error: 'Cross-origin requests are not allowed' });
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Headers': 'content-type, x-ai2cli-code',
        'Access-Control-Allow-Methods': 'POST,OPTIONS,GET,HEAD,PUT',
      });
      res.end();
      return;
    }

    if (pathname === '/' || pathname === '') {
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      this._sendJson(res, 200, {
        name: 'ai2cli preview bridge',
        formName: this.state.formName,
        endpoints: [
          'GET /preview/state',
          'GET /preview/yail',
          'GET /preview/poll?since=<stateSeq>&timeout=<ms>',
          'GET /preview/events',
          'POST /preview/screen',
          'GET /assets/<path>',
          'GET /ode/download/file/<projectId>/<path>',
          'POST /rendezvous/',
          'GET /rendezvous/<key>',
        ],
      });
      return;
    }

    if (pathname === '/rendezvous/' || pathname === '/rendezvous') {
      if (req.method === 'POST') {
        let body;
        try {
          body = await readBody(req, RENDEZVOUS_BODY_LIMIT_BYTES);
        } catch (err) {
          this._sendJson(res, err.statusCode || 400, { error: err.message });
          return;
        }
        const params = new URLSearchParams(body.toString('utf8'));
        const key = params.get('key');
        if (!key) {
          this._sendJson(res, 400, { error: 'Missing key' });
          return;
        }
        const registration = {};
        for (const [k, v] of params.entries()) {
          registration[k] = v;
        }
        if (this.lan && !this._isAuthorized(req, url, { allowRendezvousKey: key })) {
          this._sendText(res, 403, 'Invalid session key\n');
          return;
        }
        this.registrations.set(key, registration);
        this.state.companionRegistration = {
          key,
          ipaddr: registration.ipaddr || null,
          port: registration.port || null,
          version: registration.version || null,
          webrtc: registration.webrtc || null,
          os: registration.os || 'Android',
          receivedAt: new Date().toISOString(),
        };
        this.state.stateSeq++;
        this._notify();
        this._sendText(res, 200, 'OK\n');
        if (this.pushEnabled && key === this.expectedRendezvousKey) {
          const ipaddr = registration.ipaddr;
          if (ipaddr && registration.webrtc !== 'true') {
            const target = this._setCompanion(`http://${ipaddr}:8001`, this.sessionCode);
            target.modeMismatch = false;
            this.connectCompanion().catch(() => {});
          } else if (registration.webrtc === 'true') {
            let c = this.companion;
            if (!c) {
              // Keep a diagnostic target even when WebRTC is selected before
              // any legacy connection was established.
              const targetUrl = ipaddr
                ? `http://${ipaddr}:8001`
                : 'webrtc://legacy-disabled';
              c = this._setCompanion(targetUrl, this.sessionCode);
            }
            this._stopValuePolling();
            this._clearConnectRetry();
            this._abortActivePush();
            c.connected = false;
            c.lastError = WEBRTC_MODE_ERROR;
            c.modeMismatch = true;
            c.pollHealthy = false;
            this.state.companion = this._companionState(c);
            this.state.stateSeq++;
            this._notify();
            this._log(WEBRTC_MODE_ERROR);
          }
        }
        return;
      }
      if (req.method === 'GET') {
        if (!this._isAuthorized(req, url)) {
          this._sendJson(res, 401, { error: 'Session code required' });
          return;
        }
        this._sendText(res, 200, 'ai2cli rendezvous endpoint\n');
        return;
      }
      this._sendMethodNotAllowed(res, req, ['GET', 'POST']);
      return;
    }

    if (pathname === '/rendezvous/test') {
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      this._sendText(res, 200, 'Connection OK\n', 'application/json', { 'Cache-Control': 'no-cache' });
      return;
    }

    if (pathname.startsWith('/rendezvous/')) {
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      const key = decodeURIComponent(pathname.slice('/rendezvous/'.length));
      if (this.lan && !this._isAuthorized(req, url, { allowRendezvousKey: key })) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      const registration = this.registrations.get(key);
      const body = registration ? JSON.stringify(registration) : '';
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, must-revalidate',
        Expires: 'Fri, 01 Jan 1990 00:00:00 GMT',
      });
      res.end(body);
      return;
    }

    if (pathname === '/preview/state' || pathname === '/preview/status') {
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      const parsed = this._parseProjectionOrReject(res, url);
      if (!parsed.ok) {
        return;
      }
      this._sendJson(res, 200, this.getProjectedState(parsed.projection));
      return;
    }

    if (pathname === '/preview/screen') {
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      if (req.method !== 'POST') {
        this._sendJson(res, 405, { error: 'Use POST /preview/screen with {"screen":"ScreenName"}' });
        return;
      }
      let body;
      try {
        body = await readBody(req);
      } catch (err) {
        this._sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }
      let screen;
      const text = body.toString('utf8').trim();
      if (text.startsWith('{')) {
        try {
          const parsed = JSON.parse(text);
          screen = parsed && parsed.screen;
        } catch (err) {
          this._sendJson(res, 400, { error: `Invalid JSON body: ${err.message}` });
          return;
        }
      } else if (text) {
        screen = new URLSearchParams(text).get('screen');
      }
      if (typeof screen !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(screen)) {
        this._sendJson(res, 400, {
          error: 'Missing or invalid "screen" (expected screen name such as Screen2)',
        });
        return;
      }
      try {
        const result = await this.switchScreen(screen, { force: true });
        this._sendJson(res, 200, {
          ...this.getState(),
          switched: result.changed,
          screen: result.screen,
        });
      } catch (err) {
        this._sendJson(res, err.statusCode || 400, {
          error: err && err.message ? err.message : String(err),
        });
      }
      return;
    }

    if (pathname === '/preview/yail') {
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      if (!this.yail) {
        this._sendJson(res, 503, {
          error: this.state.generationError || 'No YAIL generated yet',
          revision: this.state.revision,
        });
        return;
      }
      this._sendText(res, 200, this.yail, 'text/plain; charset=utf-8', {
        'X-AI2CLI-Revision': String(this.state.revision),
        'X-AI2CLI-StateSeq': String(this.state.stateSeq),
      });
      return;
    }

    if (pathname === '/preview/poll') {
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      const since = Number(url.searchParams.get('since') || '0');
      const timeout = Math.max(
        0,
        Math.min(30000, Number(url.searchParams.get('timeout') || '10000'))
      );
      const parsed = this._parseProjectionOrReject(res, url, { includeSeq: true });
      if (!parsed.ok) {
        return;
      }
      const projection = parsed.projection;
      const fullState = this.getState();
      const data = projection ? projectState(fullState, projection) : fullState;
      if (data.stateSeq > since || timeout === 0) {
        this._sendJson(res, 200, data);
        return;
      }
      await new Promise((resolve) => {
        const waiter = {
          since,
          projection,
          resolve: (state) => {
            try {
              const payloadState = waiter.projection
                ? projectState(state, waiter.projection)
                : state;
              if (!res.destroyed && !res.writableEnded) {
                this._sendJson(res, 200, payloadState);
              }
            } catch (_) {
              // The client may have closed while the state was being written.
            } finally {
              resolve();
            }
          },
          timer: null,
        };
        waiter.timer = setTimeout(() => {
          this._pollWaiters.delete(waiter);
          try {
            const current = this.getState();
            if (!res.destroyed && !res.writableEnded) {
              this._sendJson(
                res,
                200,
                waiter.projection ? projectState(current, waiter.projection) : current
              );
            }
          } catch (_) {
            // The client may have closed while the timeout response was written.
          } finally {
            resolve();
          }
        }, timeout);
        if (typeof waiter.timer.unref === 'function') {
          waiter.timer.unref();
        }
        this._pollWaiters.add(waiter);
        res.on('close', () => {
          if (this._pollWaiters.has(waiter)) {
            clearTimeout(waiter.timer);
            this._pollWaiters.delete(waiter);
            resolve();
          }
        });
      });
      return;
    }

    if (pathname === '/preview/events') {
      if (!this._isAuthorized(req, url)) {
        this._sendJson(res, 401, { error: 'Session code required' });
        return;
      }
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      const parsed = this._parseProjectionOrReject(res, url, { includeSeq: true });
      if (!parsed.ok) {
        return;
      }
      const projection = parsed.projection;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(
        `retry: 1000\nevent: state\ndata: ${JSON.stringify(
          this.getProjectedState(projection)
        )}\n\n`
      );
      this._sseClients.set(res, projection);
      req.on('close', () => {
        this._sseClients.delete(res);
      });
      return;
    }

    if (pathname.startsWith('/assets/')) {
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      this._serveAsset(res, req, pathname.slice('/assets/'.length), url);
      return;
    }

    if (pathname.startsWith('/ode/download/file/')) {
      if (req.method !== 'GET') {
        this._sendMethodNotAllowed(res, req, 'GET');
        return;
      }
      const rest = pathname.slice('/ode/download/file/'.length);
      const slash = rest.indexOf('/');
      if (slash === -1) {
        this._sendJson(res, 404, { error: 'Asset not found' });
        return;
      }
      const projectId = decodeURIComponent(rest.slice(0, slash));
      const assetPath = rest.slice(slash + 1);
      if (!projectId || !assetPath) {
        this._sendJson(res, 404, { error: 'Asset not found' });
        return;
      }
      this._serveAsset(res, req, assetPath, url);
      return;
    }

    this._sendJson(res, 404, { error: 'Not found' });
  }

  async start() {
    if (this._stopped) {
      throw new Error('Bridge has been stopped');
    }
    try {
      // Always validate the project and generate REPL YAIL before serving anything.
      await this._rebuildInternal(true);
      if (this._stopped) {
        throw new Error('Bridge has been stopped');
      }

      this.server = http.createServer((req, res) => {
        this._handleRequest(req, res).catch((err) => {
          try {
            if (!res.headersSent) {
              this._sendJson(res, 500, { error: err.message || String(err) });
            } else {
              res.end();
            }
          } catch (_) {
            // ignore
          }
        });
      });
      await new Promise((resolve, reject) => {
        this.server.once('error', reject);
        this.server.listen(this.requestedPort, this.host, () => resolve());
      });
      if (this._stopped) {
        throw new Error('Bridge has been stopped');
      }
      this.server.on('error', (err) => this._log(`preview server error: ${err.message}`));
      this.port = this.server.address().port;
      this.state.server = { host: this.host, port: this.port, lan: this.lan };
      this.state.stateSeq++;
      this._heartbeatTimer = setInterval(() => {
        for (const res of this._sseClients.keys()) {
          try {
            res.write(': ping\n\n');
          } catch (_) {
            this._sseClients.delete(res);
          }
        }
      }, 15000);
      if (typeof this._heartbeatTimer.unref === 'function') {
        this._heartbeatTimer.unref();
      }

      this._startWatcher();

      if (this.usbOptions) {
        this.usb = setupUsb({
          port: this.port,
          device: this.usbOptions.device,
          adbPath: this.usbOptions.adbPath,
        });
        this.state.usb = {
          serial: this.usb.serial,
          bridgePort: this.usb.bridgePort,
          forward: this.usb.forward,
          reverse: this.usb.reverse,
          companionUrl: this.usb.companionUrl,
        };
        this._setCompanion(this.usb.companionUrl, this.usb.hmacKey);
        // The Companion may still be starting its AppInvHTTPD; connectCompanion
        // schedules the retry loop if it is not reachable yet.
        await this.connectCompanion();
      } else if (this.companionUrl) {
        const companion = this._setCompanion(this.companionUrl, this.defaultHmacKey);
        await this.connectCompanion();
        if (!companion.connected) {
          this.scheduleConnectRetry(companion, 60);
        }
      }

      if (this._stopped) {
        throw new Error('Bridge has been stopped');
      }
      this._notify();
      return this;
    } catch (err) {
      try {
        await this.stop();
      } catch (_) {
        // Preserve the original start failure.
      }
      throw err;
    }
  }

  async stop() {
    if (this._stopPromise) {
      return this._stopPromise;
    }
    this._stopPromise = (async () => {
      if (this._stopped && !this.server && !this._buildChain && !this._pushChain) {
        return;
      }
      this._stopped = true;
      this._stopWatcher();
      this._stopValuePolling();
      if (this.companion) {
        this.companion.pollHealthy = false;
        if (this.state.companion) {
          this.state.companion = this._companionState(this.companion);
        }
      }
      this._clearConnectRetry();
      this._abortActivePush();
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
      for (const waiter of Array.from(this._pollWaiters)) {
        clearTimeout(waiter.timer);
        this._pollWaiters.delete(waiter);
        try {
          waiter.resolve(this.getState());
        } catch (_) {
          // ignore
        }
      }
      for (const res of Array.from(this._sseClients.keys())) {
        try {
          res.end();
        } catch (_) {
          // ignore
        }
        this._sseClients.delete(res);
      }
      if (this.usb) {
        cleanupUsb(this.usb);
      }
      const server = this.server;
      this.server = null;
      if (server) {
        await new Promise((resolve) => {
          let resolved = false;
          const finish = () => {
            if (!resolved) {
              resolved = true;
              resolve();
            }
          };
          try {
            server.close(finish);
          } catch (_) {
            finish();
          }
          if (typeof server.closeAllConnections === 'function') {
            try {
              server.closeAllConnections();
            } catch (_) {
              // ignore
            }
          }
        });
      }
      if (this._buildChain) {
        try {
          await this._buildChain;
        } catch (_) {
          // ignore
        }
      }
      if (this._pushChain) {
        try {
          await this._pushChain;
        } catch (_) {
          // ignore
        }
      }
      this._closeYailSession();
    })();
    return this._stopPromise;
  }
}

function createPreviewBridge(options) {
  return new PreviewBridge(options);
}

module.exports = {
  PreviewBridge,
  createPreviewBridge,
  setupUsb,
  cleanupUsb,
  sha1Hex,
  hmacSha1Hex,
  quoteUnicode,
  PROTECT_ENUM_ANDROID,
  DEFAULT_PORT,
  COMPANION_PACKAGE,
  COMPANION_ACTIVITY,
  defaultAssetsDir,
  findProjectProperties,
  parseSimpleProperties,
  listAssets,
  getCompanionVersion,
  putAsset,
  readBody,
  loadCompanionExtensions,
  postNewblocks,
  pollCompanionValues,
  COMPANION_VALUES_TIMEOUT_MS,
  listProjectScreens,
  findScreenFiles,
  defaultSourceDir,
};
