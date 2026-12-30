'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const {
  createPreviewBridge,
  PreviewBridge,
  setupUsb,
  sha1Hex,
  hmacSha1Hex,
  quoteUnicode,
  PROTECT_ENUM_ANDROID,
  readBody,
} = require('../src/preview-companion');

const ROOT = path.resolve(__dirname, '..');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');

function copySampleProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-preview-'));
  const project = path.join(dir, 'sample-project');
  fs.cpSync(SAMPLE, project, { recursive: true });
  const assetsDir = path.join(project, 'assets');
  fs.mkdirSync(path.join(assetsDir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(assetsDir, 'hello.txt'), 'hello');
  fs.writeFileSync(path.join(assetsDir, 'media', 'note.txt'), 'nested asset');
  const scmDir = path.join(project, 'src', 'com', 'example', 'clock');
  return {
    project,
    assetsDir,
    scmPath: path.join(scmDir, 'Screen1.scm'),
    bkyPath: path.join(scmDir, 'Screen1.bky'),
  };
}

function addSecondScreen(project) {
  const scmDir = path.join(project, 'src', 'com', 'example', 'clock');
  const scm = fs.readFileSync(path.join(scmDir, 'Screen1.scm'), 'utf8');
  fs.writeFileSync(path.join(scmDir, 'Screen2.scm'), scm.replace('"$Name":"Screen1"', '"$Name":"Screen2"'));
  fs.copyFileSync(path.join(scmDir, 'Screen1.bky'), path.join(scmDir, 'Screen2.bky'));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function startMockCompanion({
  hmacKey = 'emulator',
  resetSeqOnVersion = true,
  holdValuesMs = 0,
  holdVersionMs = 0,
  holdNewblocksMs = 0,
  port = 0,
} = {}) {
  const state = {
    versions: 0,
    posts: [],
    puts: [],
    assets: new Map(),
    seq: 1,
    lastValuesPoll: 0,
    errors: [],
    valuesPending: [],
    valuesWaiters: [],
    activeValues: 0,
    maxActiveValues: 0,
    valuesRequests: 0,
    valuesAborted: 0,
    valuesSocketsClosed: 0,
    heldValuesSockets: [],
    failNextNewblocks: false,
    failNextValues: false,
    holdVersionMs,
    holdNewblocksMs,
    activeNewblocks: 0,
    newblocksAborted: 0,
    nextValuesPayload: null,
  };
  const emitValues = (values) => {
    if (state.valuesWaiters.length > 0) {
      const waiter = state.valuesWaiters.shift();
      clearTimeout(waiter.timer);
      waiter.resolve(values);
      return;
    }
    state.valuesPending.push(...values);
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/_getversion') {
        state.versions++;
        if (resetSeqOnVersion) {
          state.seq = 1;
        }
        if (state.holdVersionMs > 0) {
          await new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) {
                return;
              }
              settled = true;
              clearTimeout(timer);
              resolve();
            };
            const timer = setTimeout(finish, state.holdVersionMs);
            if (typeof timer.unref === 'function') {
              timer.unref();
            }
            res.on('close', finish);
          });
          if (res.destroyed || req.socket.destroyed) {
            return;
          }
        }
        const body = JSON.stringify({
          version: '2.81',
          fingerprint: 'mock-fingerprint',
          installer: 'test',
          package: 'edu.mit.appinventor.aicompanion3',
          fqcn: true,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(body);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/_newblocks') {
        const body = await readRequestBody(req);
        if (state.holdNewblocksMs > 0) {
          state.activeNewblocks++;
          await new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) {
                return;
              }
              settled = true;
              clearTimeout(timer);
              state.activeNewblocks--;
              resolve();
            };
            const timer = setTimeout(finish, state.holdNewblocksMs);
            if (typeof timer.unref === 'function') {
              timer.unref();
            }
            res.on('close', () => {
              if (!res.writableEnded) {
                state.newblocksAborted++;
              }
              finish();
            });
          });
          if (res.destroyed || req.socket.destroyed) {
            return;
          }
        }
        if (state.failNextNewblocks) {
          state.failNextNewblocks = false;
          req.socket.destroy();
          return;
        }
        const params = new URLSearchParams(body.toString('utf8'));
        const code = params.get('code') || '';
        const seq = params.get('seq') || '';
        const blockid = params.get('blockid') || '';
        const mac = params.get('mac') || '';
        const expected = hmacSha1Hex(hmacKey, code + seq + blockid);
        if (mac !== expected) {
          state.errors.push('bad mac');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'BAD', message: 'Security Error: Invalid MAC' }));
          return;
        }
        if (Number(seq) !== state.seq) {
          state.errors.push(`bad seq expected ${state.seq} got ${seq}`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'BAD', message: 'Security Error: Invalid Seq' }));
          return;
        }
        state.seq++;
        state.posts.push({ seq: Number(seq), blockid, code });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'OK',
            values: [{ type: 'return', blockid: '-1', status: 'OK', value: '*nothing*' }],
          })
        );
        return;
      }
      if (req.method === 'POST' && url.pathname === '/_values') {
        state.lastValuesPoll++;
        state.valuesRequests++;
        state.activeValues++;
        state.maxActiveValues = Math.max(state.maxActiveValues, state.activeValues);
        await readRequestBody(req);
        if (state.failNextValues) {
          state.failNextValues = false;
          state.activeValues--;
          req.socket.destroy();
          return;
        }
        let values = state.valuesPending.splice(0);
        if (values.length === 0 && holdValuesMs > 0) {
          const heldSocket = req.socket;
          state.heldValuesSockets.push(heldSocket);
          heldSocket.once('close', () => {
            state.valuesSocketsClosed++;
          });
          values = await new Promise((resolve) => {
            let settled = false;
            const finish = (result) => {
              if (settled) {
                return;
              }
              settled = true;
              resolve(result);
            };
            const waiter = { resolve: finish, timer: null };
            state.valuesWaiters.push(waiter);
            waiter.timer = setTimeout(() => {
              const index = state.valuesWaiters.indexOf(waiter);
              if (index >= 0) {
                state.valuesWaiters.splice(index, 1);
              }
              finish([]);
            }, holdValuesMs);
            res.on('close', () => {
              if (res.writableEnded) {
                return;
              }
              const index = state.valuesWaiters.indexOf(waiter);
              if (index >= 0) {
                state.valuesWaiters.splice(index, 1);
              }
              clearTimeout(waiter.timer);
              state.valuesAborted++;
              finish([]);
            });
          });
        }
        state.activeValues--;
        if (state.nextValuesPayload) {
          const payload = state.nextValuesPayload;
          state.nextValuesPayload = null;
          if (!res.destroyed && !res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(payload));
          }
          return;
        }
        if (!res.destroyed && !res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'OK', values }));
        }
        return;
      }
      if (req.method === 'PUT') {
        const filename = url.searchParams.get('filename');
        const body = await readRequestBody(req);
        if (!filename) {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('NOTOK');
          return;
        }
        state.puts.push({ filename, body });
        state.assets.set(filename, body);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    } catch (err) {
      state.errors.push(err.message);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end('error');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        state,
        emitValues,
        close: () => {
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

async function waitFor(predicate, { timeoutMs = 30000, intervalMs = 50, label = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const value = predicate();
    if (value) {
      return value;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

function createTestBridge(project, mock, overrides = {}) {
  return createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock ? mock.url : undefined,
    hmacKey: 'emulator',
    watch: false,
    log: () => {},
    ...overrides,
  });
}

test('protocol helpers match the upstream Companion scheme', () => {
  assert.equal(
    hmacSha1Hex('key', 'The quick brown fox jumps over the lazy dog'),
    'de7c9b85b8b78aa6bc8a7a36f70a90701c9db4d9'
  );
  assert.equal(
    sha1Hex('abcabc'),
    crypto.createHash('sha1').update('abcabc').digest('hex')
  );
  assert.equal(quoteUnicode('a\n\u4e2d'), 'a\n\\u4e2d');
  assert.match(PROTECT_ENUM_ANDROID, /define-syntax protect-enum/);
});

test('setupUsb fails gracefully with manual instructions when adb is missing', () => {
  const missing = path.join(os.tmpdir(), 'ai2cli-no-such-adb-binary');
  assert.throws(
    () => setupUsb({ port: 8000, adbPath: missing }),
    (err) => {
      assert.match(err.message, /adb was not found/);
      assert.match(err.message, /Manual USB connection steps/);
      assert.match(err.message, /adb reverse tcp:8000 tcp:8000/);
      assert.match(err.message, /adb forward tcp:8001 tcp:8001/);
      assert.match(err.message, /edu\.mit\.appinventor\.aicompanion3\/\.Screen1/);
      return true;
    }
  );
});

test('bridge rejects invalid .bky before serving anything', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-preview-bad-'));
  const scmPath = path.join(dir, 'Screen1.scm');
  const bkyPath = path.join(dir, 'Screen1.bky');
  fs.copyFileSync(
    path.join(ROOT, 'test', 'fixtures', 'upstream', 'backgroundColor', 'Screen1.scm'),
    scmPath
  );
  fs.writeFileSync(bkyPath, '<xml><block></xml>');
  const bridge = createPreviewBridge({
    scmPath,
    bkyPath,
    packageName: 'fakepackagename',
    port: 0,
    watch: false,
    push: false,
    log: () => {},
  });
  try {
    await assert.rejects(bridge.start(), /Invalid \.bky XML/);
    assert.equal(bridge.port, null);
    assert.equal(bridge.server, null);
  } finally {
    await bridge.stop();
  }
});

test('LAN gate requires the session code only for non-loopback requests', () => {
  const { scmPath, bkyPath } = copySampleProject();
  const bridge = new PreviewBridge({
    scmPath,
    bkyPath,
    packageName: 'com.example.clock.Screen1',
    lan: true,
    sessionCode: 'abcabc',
  });
  const remote = { socket: { remoteAddress: '10.0.0.5' }, headers: {} };
  const loopback = { socket: { remoteAddress: '127.0.0.1' }, headers: {} };
  const urlNoCode = new URL('http://example.test/preview/state');
  const urlWithCode = new URL('http://example.test/preview/state?code=abcabc');
  assert.equal(bridge._isAuthorized(remote, urlNoCode), false);
  assert.equal(bridge._isAuthorized(remote, urlWithCode), true);
  assert.equal(
    bridge._isAuthorized(
      { socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-ai2cli-code': 'abcabc' } },
      urlNoCode
    ),
    true
  );
  assert.equal(bridge._isAuthorized(loopback, urlNoCode), true);
  assert.equal(
    bridge._isAuthorized(remote, urlNoCode, { allowRendezvousKey: sha1Hex('abcabc') }),
    true
  );
  assert.equal(
    bridge._isAuthorized(remote, urlNoCode, { allowRendezvousKey: sha1Hex('wrong!') }),
    false
  );
});

test('preview bridge pushes REPL YAIL and assets, serves endpoints, and live-reloads edits', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion();
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: true,
    debounceMs: 60,
    log: (message) => logs.push(message),
  });

  try {
    await bridge.start();
    assert.ok(bridge.port > 0);
    assert.equal(bridge.state.revision, 1);
    assert.match(bridge.yail, /\(clear-current-form\)/);
    assert.match(bridge.yail, /\(define-event Button1 Click\(\)/);
    assert.match(bridge.yail, /\(call-Initialize-of-components 'Screen1/);

    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial YAIL push' });
    assert.ok(mock.state.versions >= 1, 'bridge should call /_getversion');

    const first = mock.state.posts[0];
    assert.equal(first.blockid, '-1');
    assert.ok(first.code.includes(PROTECT_ENUM_ANDROID));
    assert.ok(first.code.includes('(clear-current-form)'));
    assert.ok(first.code.includes('(define-event Button1 Click()'));
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));

    await waitFor(() => mock.state.puts.length >= 2, { label: 'asset uploads' });
    assert.equal(mock.state.assets.get('hello.txt').toString(), 'hello');
    assert.equal(mock.state.assets.get('media/note.txt').toString(), 'nested asset');
    assert.equal(bridge.state.lastPush.ok, true);
    assert.equal(bridge.state.lastPush.revision, 1);

    // Read-only endpoints used by tooling/mock clients.
    const stateRes = await fetch(`${bridge.url}/preview/state`);
    assert.equal(stateRes.status, 200);
    const stateJson = await stateRes.json();
    assert.equal(stateJson.revision, 1);
    assert.equal(stateJson.server.port, bridge.port);
    assert.ok(stateJson.assets.some((a) => a.name === 'hello.txt'));
    assert.ok(stateJson.assets.some((a) => a.name === 'media/note.txt'));

    const yailRes = await fetch(`${bridge.url}/preview/yail`);
    assert.equal(yailRes.status, 200);
    assert.equal(yailRes.headers.get('x-ai2cli-revision'), '1');
    assert.equal(await yailRes.text(), bridge.yail);

    const assetRes = await fetch(`${bridge.url}/ode/download/file/clock/hello.txt`);
    assert.equal(assetRes.status, 200);
    assert.equal(await assetRes.text(), 'hello');
    const etag = assetRes.headers.get('etag');
    assert.ok(etag);
    const cached = await fetch(`${bridge.url}/assets/hello.txt`, {
      headers: { 'If-None-Match': etag },
    });
    assert.equal(cached.status, 304);
    const nestedRes = await fetch(`${bridge.url}/assets/media/note.txt`);
    assert.equal(await nestedRes.text(), 'nested asset');
    const traversal = await fetch(`${bridge.url}/assets/..%2F..%2Fpackage.json`);
    assert.equal(traversal.status, 400);

    // Rendezvous handshake mimicked by the Companion launcher form.
    const rendezvousKey = sha1Hex('somecode');
    const postRes = await fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key: rendezvousKey,
        ipaddr: '192.0.2.10',
        port: '9987',
        webrtc: 'false',
        version: '2.81',
        api: '36',
        installer: 'test',
        aid: 'aid',
        r2: 'true',
        useproxy: 'true',
      }).toString(),
    });
    assert.equal(postRes.status, 200);
    assert.equal(await postRes.text(), 'OK\n');
    const lookup = await fetch(`${bridge.url}/rendezvous/${rendezvousKey}`);
    const registration = await lookup.json();
    assert.equal(registration.ipaddr, '192.0.2.10');
    assert.equal(registration.webrtc, 'false');
    const testRes = await fetch(`${bridge.url}/rendezvous/test`);
    assert.equal(await testRes.text(), 'Connection OK\n');

    // Live reload: edit the .scm and long-poll the bridge; the updated YAIL is pushed.
    const seqBefore = bridge.state.stateSeq;
    const pollPromise = fetch(
      `${bridge.url}/preview/poll?since=${seqBefore}&timeout=25000`
    ).then((r) => r.json());
    const scm = fs.readFileSync(project.scmPath, 'utf8');
    assert.ok(scm.includes('ClockTest'));
    fs.writeFileSync(project.scmPath, scm.replace('ClockTest', 'LiveReloadTitle'));
    const polled = await pollPromise;
    assert.ok(polled.stateSeq > seqBefore, 'poll should resolve on rebuild');
    assert.equal(polled.revision, 2);
    await waitFor(() => mock.state.posts.length >= 2, { label: 'reload YAIL push' });
    const second = mock.state.posts[mock.state.posts.length - 1];
    assert.match(second.code, /LiveReloadTitle/);
    assert.match(second.code, /\(clear-current-form\)/);
    assert.equal(second.blockid, '-1');
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));

    // Live reload: touching the .bky also triggers a rebuild and push.
    const postsBeforeBky = mock.state.posts.length;
    const bky = fs.readFileSync(project.bkyPath, 'utf8');
    fs.writeFileSync(project.bkyPath, bky.replace('x="-26"', 'x="-99"'));
    await waitFor(() => mock.state.posts.length > postsBeforeBky, {
      label: 'bky change push',
    });
    assert.equal(bridge.state.revision, 3);

    // Live reload: changing an asset re-uploads the asset and pushes the form again.
    const putsBeforeAsset = mock.state.puts.length;
    fs.writeFileSync(path.join(project.assetsDir, 'hello.txt'), 'hello version 2');
    await waitFor(() => mock.state.puts.length > putsBeforeAsset, {
      label: 'asset re-upload',
    });
    assert.equal(mock.state.assets.get('hello.txt').toString(), 'hello version 2');
    const assetState = await (await fetch(`${bridge.url}/preview/state`)).json();
    assert.ok(assetState.assets.find((a) => a.name === 'hello.txt').size === 'hello version 2'.length);

    // Editing the asset also queues a code push; make sure the compound set stays valid.
    await waitFor(
      () =>
        mock.state.posts[mock.state.posts.length - 1].code.includes('LiveReloadTitle'),
      { label: 'latest push retains updated form' }
    );
  } finally {
    await bridge.stop();
    await mock.close();
  }
  assert.ok(logs.some((line) => line.startsWith('connected to Companion')));
});

test('preview bridge serializes Companion /_values long polls and keeps processing events after screen switches', async () => {
  const project = copySampleProject();
  addSecondScreen(project.project);
  const mock = await startMockCompanion({
    hmacKey: 'emulator',
    resetSeqOnVersion: false,
    holdValuesMs: 5000,
  });
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: (message) => logs.push(message),
  });

  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial YAIL push' });
    await waitFor(() => mock.state.valuesRequests >= 1, { label: 'initial value poll' });

    // The Companion's /_values handler blocks for up to 10 seconds. This event
    // deliberately arrives after the bridge's old 1200ms client timeout.
    await new Promise((resolve) => setTimeout(resolve, 1700));
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen2' && mock.state.posts.length >= 2,
      { label: 'screen switch to Screen2' }
    );
    assert.equal(mock.state.maxActiveValues, 1, '/_values polls must not overlap');
    assert.ok(logs.some((line) => line.includes('[companion] pushScreen Screen2')));
    assert.match(mock.state.posts[1].code, /Screen2/);

    // A later button event must still be processed after the screen switch.
    await waitFor(() => mock.state.activeValues >= 1, { label: 'value poll after switch' });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen1' && mock.state.posts.length >= 3,
      { label: 'popScreen back to Screen1' }
    );
    assert.ok(logs.some((line) => line.includes('[companion] popScreen')));
    assert.match(mock.state.posts[2].code, /Screen1/);
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge deduplicates duplicate pushScreen events without corrupting screen history', async () => {
  const project = copySampleProject();
  addSecondScreen(project.project);
  const mock = await startMockCompanion({
    hmacKey: 'emulator',
    resetSeqOnVersion: false,
    holdValuesMs: 5000,
  });
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: (message) => logs.push(message),
  });
  const pushLogCount = (screen) =>
    logs.filter((line) => line.includes(`[companion] pushScreen ${screen}`)).length;
  const settleSwitches = () => bridge._companionSwitchChain;
  const historyScreens = () => bridge._screenHistory.map((entry) => entry.screen);

  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial YAIL push' });
    await waitFor(() => mock.state.activeValues >= 1, { label: 'initial value poll' });

    // pushScreen naming the already-current screen is a no-op.
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen1' }]);
    await waitFor(() => pushLogCount('Screen1') >= 1, {
      label: 'duplicate current-screen push',
    });
    await settleSwitches();
    assert.equal(bridge.state.revision, 1);
    assert.equal(mock.state.posts.length, 1);
    assert.deepEqual(historyScreens(), []);

    // The Companion emits the same navigation twice around the genuine switch.
    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value poll before Screen2 switch',
    });
    mock.emitValues([
      { type: 'pushScreen', status: 'OK', screen: 'Screen2' },
      { type: 'pushScreen', status: 'OK', screen: 'Screen2' },
    ]);
    await waitFor(() => pushLogCount('Screen2') >= 2, {
      label: 'duplicate Screen2 push entries',
    });
    await settleSwitches();
    await waitFor(
      () => bridge.state.screen === 'Screen2' && mock.state.posts.length >= 2,
      { label: 'single Screen2 switch' }
    );
    assert.equal(bridge.state.revision, 2, 'duplicate push must not rebuild twice');
    assert.equal(mock.state.posts.length, 2, 'duplicate push must not push twice');
    assert.deepEqual(historyScreens(), ['Screen1']);
    assert.match(mock.state.posts[1].code, /Screen2/);

    // A duplicate current-screen push after the switch still does not rebuild.
    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value poll before duplicate current push',
    });
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(() => pushLogCount('Screen2') >= 3, {
      label: 'duplicate current Screen2 push',
    });
    await settleSwitches();
    assert.equal(bridge.state.revision, 2);
    assert.equal(mock.state.posts.length, 2);
    assert.deepEqual(historyScreens(), ['Screen1']);

    // A genuine push back to Screen1 gives two real history entries.
    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value poll before Screen1 switch',
    });
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen1' }]);
    await waitFor(() => pushLogCount('Screen1') >= 2, {
      label: 'genuine Screen1 push',
    });
    await settleSwitches();
    await waitFor(
      () => bridge.state.screen === 'Screen1' && mock.state.posts.length >= 3,
      { label: 'genuine Screen1 switch' }
    );
    assert.equal(bridge.state.revision, 3);
    assert.deepEqual(historyScreens(), ['Screen1', 'Screen2']);

    // popScreen must walk the real history: Screen1 -> Screen2 -> original Screen1.
    // A duplicate history entry would make the second pop land on Screen2 again.
    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value poll before first popScreen',
    });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen2' && mock.state.posts.length >= 4,
      { label: 'first popScreen to Screen2' }
    );
    assert.equal(bridge.state.revision, 4);
    assert.deepEqual(historyScreens(), ['Screen1']);

    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value poll before second popScreen',
    });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen1' && mock.state.posts.length >= 5,
      { label: 'second popScreen to Screen1' }
    );
    assert.equal(bridge.state.revision, 5);
    assert.deepEqual(historyScreens(), []);
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge preserves sequence state and /_values polling across reconnect', async () => {
  const project = copySampleProject();
  addSecondScreen(project.project);
  const mock = await startMockCompanion({
    hmacKey: 'emulator',
    resetSeqOnVersion: false,
    holdValuesMs: 500,
  });
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: (message) => logs.push(message),
  });

  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial YAIL push' });

    await waitFor(() => mock.state.activeValues >= 1, { label: 'initial value poll' });
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen2' && mock.state.posts.length >= 2,
      { label: 'first screen switch' }
    );

    await waitFor(() => mock.state.activeValues >= 1, { label: 'value poll after first switch' });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () => bridge.state.screen === 'Screen1' && mock.state.posts.length >= 3,
      { label: 'subsequent popScreen event' }
    );

    // Fail the next push at the transport level after an event switches screens.
    const postsBeforeAutoReconnect = mock.state.posts.length;
    mock.state.failNextNewblocks = true;
    await waitFor(() => mock.state.activeValues >= 1, { label: 'value poll before failure' });
    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === false &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok === false,
      { label: 'failed push disconnect' }
    );
    assert.equal(bridge.state.screen, 'Screen2');
    assert.equal(bridge.state.revision, 4);
    assert.equal(bridge.state.companion.pollHealthy, false);

    // A failed push schedules reconnect/push automatically; no manual
    // connectCompanion call is required.
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        mock.state.posts.length > postsBeforeAutoReconnect &&
        bridge.state.lastPush &&
        bridge.state.lastPush.ok,
      { label: 'automatic reconnect push' }
    );
    const postsBeforeReconnect = mock.state.posts.length;
    assert.equal(mock.state.posts[mock.state.posts.length - 1].seq, 4);

    // Button events must keep flowing after reconnect.
    await waitFor(() => mock.state.activeValues >= 1, {
      label: 'value polling resumed after reconnect',
    });
    mock.emitValues([{ type: 'popScreen', status: 'OK' }]);
    await waitFor(
      () =>
        bridge.state.screen === 'Screen1' &&
        mock.state.posts.length > postsBeforeReconnect,
      { label: 'post-reconnect screen switch' }
    );
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge reports generation errors without losing the last good YAIL', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion();
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: true,
    debounceMs: 50,
    log: () => {},
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    const goodRevision = bridge.state.revision;
    const goodYail = bridge.yail;
    const postsBefore = mock.state.posts.length;

    fs.writeFileSync(project.bkyPath, '<xml><broken>');
    await waitFor(() => bridge.state.generationError, { label: 'generation error state' });
    assert.equal(bridge.state.ok, false);
    assert.match(bridge.state.generationError, /Invalid \.bky XML/);
    assert.equal(bridge.state.revision, goodRevision);
    assert.equal(bridge.yail, goodYail);
    assert.equal((await fetch(`${bridge.url}/preview/yail`)).status, 200);
    assert.equal(mock.state.posts.length, postsBefore, 'failed rebuild must not push');

    // Fixing the file recovers.
    fs.writeFileSync(
      project.bkyPath,
      '<xml>\n  <block type="Button1_Click" x="-26" y="-1">\n    <title name="COMPONENT_SELECTOR">Button1</title>\n    <statement name="DO"></statement>\n  </block>\n</xml>'
    );
    await waitFor(() => bridge.state.ok && bridge.state.revision > goodRevision, {
      label: 'recovery rebuild',
    });
    await waitFor(() => mock.state.posts.length > postsBefore, { label: 'recovery push' });
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge compiles .ai2 edits into one rebuild/push and keeps last good YAIL', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-preview-dsl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'modular-counter');
  fs.cpSync(path.join(ROOT, 'examples', 'modular-counter'), project, { recursive: true });
  const screenDir = path.join(project, 'src', 'com', 'example', 'counter');
  const scmPath = path.join(screenDir, 'Screen1.scm');
  const bkyPath = path.join(screenDir, 'Screen1.bky');
  const logicPath = path.join(screenDir, 'Screen1.logic.ai2');
  const mock = await startMockCompanion();
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath,
    bkyPath,
    packageName: 'com.example.counter.Screen1',
    assetsDir: path.join(project, 'assets'),
    projectRoot: project,
    sourceDir: screenDir,
    screen: 'Screen1',
    mainScreenName: 'Screen1',
    packagePrefix: 'com.example.counter',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: true,
    debounceMs: 60,
    log: (message) => logs.push(message),
  });

  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial .ai2 push' });
    assert.equal(bridge.state.revision, 1);
    const postsBefore = mock.state.posts.length;
    const originalRebuild = bridge.rebuild.bind(bridge);
    let rebuildCalls = 0;
    bridge.rebuild = async (...args) => {
      rebuildCalls++;
      return originalRebuild(...args);
    };

    const logic = fs.readFileSync(logicPath, 'utf8');
    fs.writeFileSync(
      logicPath,
      logic.replace('Display.Text = "Count: 0"', 'Display.Text = "Count: live"')
    );
    await waitFor(() => bridge.state.revision === 2, { label: '.ai2 recompile' });
    await waitFor(() => mock.state.posts.length > postsBefore, { label: '.ai2 push' });
    assert.equal(rebuildCalls, 1, '.ai2 edit triggers one rebuild');
    assert.match(mock.state.posts[mock.state.posts.length - 1].code, /Count: live/);
    assert.match(fs.readFileSync(bkyPath, 'utf8'), /Count: live/);

    // Generated .scm/.bky writes must not start a second compile/push loop.
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(bridge.state.revision, 2);
    assert.equal(mock.state.posts.length, postsBefore + 1);
    assert.equal(rebuildCalls, 1, 'generated .scm/.bky writes do not trigger another rebuild');

    const goodYail = bridge.yail;
    fs.writeFileSync(logicPath, 'var broken = (\n');
    await waitFor(() => bridge.state.generationError, { label: '.ai2 compile error' });
    assert.equal(bridge.state.ok, false);
    assert.match(bridge.state.generationError, /Screen1\.logic\.ai2/);
    assert.equal(bridge.state.revision, 2);
    assert.equal(bridge.yail, goodYail);
    assert.equal(mock.state.posts.length, postsBefore + 1);
    const yailResponse = await fetch(`${bridge.url}/preview/yail`);
    assert.equal(yailResponse.status, 200);
    assert.equal(await yailResponse.text(), goodYail);

    fs.writeFileSync(
      logicPath,
      logic.replace('Display.Text = "Count: 0"', 'Display.Text = "Count: recovered"')
    );
    await waitFor(() => bridge.state.ok && bridge.state.revision === 3, {
      label: '.ai2 recovery',
    });
    await waitFor(() => mock.state.posts.length === postsBefore + 2, {
      label: '.ai2 recovery push',
    });
    assert.match(mock.state.posts[mock.state.posts.length - 1].code, /Count: recovered/);
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge picks up an assets directory created after startup', async () => {
  const project = copySampleProject();
  fs.rmSync(project.assetsDir, { recursive: true, force: true });
  const mock = await startMockCompanion();
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: true,
    debounceMs: 50,
    log: () => {},
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    assert.equal(bridge.state.revision, 1);
    assert.equal(mock.state.puts.length, 0);

    fs.mkdirSync(project.assetsDir, { recursive: true });
    fs.writeFileSync(path.join(project.assetsDir, 'late.txt'), 'late asset');
    await waitFor(() => bridge.state.revision > 1, { label: 'late assets rebuild' });
    await waitFor(() => mock.state.puts.length >= 1, { label: 'late asset upload' });
    assert.equal(mock.state.assets.get('late.txt').toString(), 'late asset');
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview state supports compact and fields projections without asset/watcher payloads', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion();
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: true,
    debounceMs: 50,
    log: () => {},
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });

    const full = await (await fetch(`${bridge.url}/preview/state`)).json();
    assert.ok(Array.isArray(full.assets));
    assert.ok(full.watcher);
    assert.ok(full.server);
    assert.equal(full.screen, 'Screen1');

    const compact = await (await fetch(`${bridge.url}/preview/state?compact=1`)).json();
    assert.deepEqual(
      Object.keys(compact).sort(),
      ['companion', 'generationError', 'lastPush', 'revision', 'screen']
    );
    assert.equal(compact.screen, 'Screen1');
    assert.equal(compact.revision, full.revision);
    assert.equal(typeof compact.companion.connected, 'boolean');
    assert.ok('lastError' in compact.companion);
    assert.equal('assets' in compact, false);
    assert.equal('watcher' in compact, false);
    assert.equal('server' in compact, false);
    assert.equal('screens' in compact, false);

    const fields = await (
      await fetch(`${bridge.url}/preview/state?fields=screen,revision,companion.connected`)
    ).json();
    assert.deepEqual(Object.keys(fields).sort(), ['companion', 'revision', 'screen']);
    assert.deepEqual(Object.keys(fields.companion), ['connected']);

    const poll = await (
      await fetch(`${bridge.url}/preview/poll?since=0&timeout=0&compact=1`)
    ).json();
    assert.equal('stateSeq' in poll, true);
    assert.equal(poll.screen, 'Screen1');
    assert.equal('assets' in poll, false);
    assert.equal('watcher' in poll, false);

    const sseData = await new Promise((resolve, reject) => {
      const req = http.get(`${bridge.url}/preview/events?compact=1`, (res) => {
        res.setEncoding('utf8');
        let text = '';
        res.on('data', (chunk) => {
          text += chunk;
          const match = text.match(/event: state\ndata: (.*)\n/);
          if (match) {
            res.destroy();
            req.destroy();
            resolve(JSON.parse(match[1]));
          }
        });
      });
      req.on('error', (err) => {
        if (err.code !== 'ECONNRESET') {
          reject(err);
        }
      });
    });
    assert.equal('stateSeq' in sseData, true);
    assert.equal(sseData.screen, 'Screen1');
    assert.equal('assets' in sseData, false);
    assert.equal('watcher' in sseData, false);
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge reports companion poll health and event timestamps', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion({ hmacKey: 'emulator', holdValuesMs: 200 });
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: () => {},
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    await waitFor(
      () => bridge.state.companion && bridge.state.companion.pollHealthy === true,
      { label: 'healthy poll' }
    );
    assert.ok(bridge.state.companion.lastPollAt, 'lastPollAt is recorded');

    mock.emitValues([{ type: 'extensionsLoaded', status: 'OK' }]);
    await waitFor(
      () => bridge.state.companion && bridge.state.companion.lastEventAt,
      { label: 'lastEventAt recorded' }
    );

    const compact = await (await fetch(`${bridge.url}/preview/state?compact=1`)).json();
    assert.equal(typeof compact.companion.pollHealthy, 'boolean');
    assert.ok('lastPollAt' in compact.companion);
    assert.ok('lastPollError' in compact.companion);
    assert.ok('lastEventAt' in compact.companion);

    mock.state.failNextValues = true;
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.pollHealthy === false &&
        Boolean(bridge.state.companion.lastPollError),
      { label: 'unhealthy poll after /_values failure' }
    );
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.pollHealthy === true &&
        bridge.state.companion.lastPollError === null,
      { label: 'poll health recovered' }
    );
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge aborts an in-flight /_values poll promptly on stop', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion({ holdValuesMs: 5000 });
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: () => {},
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    await waitFor(
      () => mock.state.activeValues >= 1 && mock.state.valuesWaiters.length >= 1,
      { label: 'held /_values poll' }
    );
    assert.equal(mock.state.valuesSocketsClosed, 0, 'held poll socket is open before stop');
    assert.ok(
      mock.state.heldValuesSockets.length >= 1 && mock.state.heldValuesSockets.every((s) => !s.destroyed),
      'mock holds an open /_values socket'
    );

    const started = Date.now();
    await bridge.stop();
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 2000, `stop() took ${elapsed}ms`);
    await waitFor(() => mock.state.valuesAborted >= 1, {
      label: '/_values poll aborted',
      timeoutMs: 2000,
      intervalMs: 20,
    });
    await waitFor(() => mock.state.valuesSocketsClosed >= 1, {
      label: 'held /_values socket closed',
      timeoutMs: 2000,
      intervalMs: 20,
    });
    assert.ok(
      mock.state.heldValuesSockets.every((socket) => socket.destroyed),
      'the held /_values socket is closed after stop()'
    );
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge recovers a lost sequence without re-uploading unchanged assets', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion({ hmacKey: 'emulator' });
  const logs = [];
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    companionUrl: mock.url,
    hmacKey: 'emulator',
    watch: false,
    log: (message) => logs.push(message),
  });
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    await waitFor(() => mock.state.puts.length >= 2, { label: 'initial asset uploads' });
    const putsBefore = mock.state.puts.length;
    const postsBefore = mock.state.posts.length;

    // Simulate the Companion losing its sequence (e.g. process restart).
    mock.state.seq = 1;
    await bridge.schedulePush();

    await waitFor(() => mock.state.posts.length > postsBefore, { label: 'recovery push' });
    assert.equal(mock.state.posts.length, postsBefore + 1);
    assert.equal(mock.state.puts.length, putsBefore, 'no asset re-upload on sequence recovery');
    assert.match(
      mock.state.posts[mock.state.posts.length - 1].code,
      /define-syntax protect-enum/,
      'macro preamble is resent after sequence recovery'
    );
    assert.match(bridge.state.companion.lastRecoveryReason, /Invalid Seq/);
    assert.ok(logs.some((line) => /recovered Companion session/.test(line)));
    assert.equal(mock.state.errors.length, 1, 'only the first rejected push failed');
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge tears down a legacy target when Companion registers for WebRTC', async () => {
  const project = copySampleProject();
  addSecondScreen(project.project);
  const sessionCode = 'abcabc';
  const mock = await startMockCompanion({
    hmacKey: sessionCode,
    port: 8001,
    holdValuesMs: 300,
  });
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    lan: true,
    sessionCode,
    watch: false,
    log: () => {},
  });
  const key = sha1Hex(sessionCode);
  const register = (webrtc) =>
    fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key,
        ipaddr: '127.0.0.1',
        port: '9987',
        webrtc,
        version: '2.81',
      }).toString(),
    });
  try {
    await bridge.start();

    assert.equal((await register('false')).status, 200);
    await waitFor(() => mock.state.posts.length >= 1, { label: 'legacy connect push' });
    await waitFor(() => mock.state.activeValues >= 1, { label: 'legacy poll running' });

    assert.equal((await register('true')).status, 200);
    await waitFor(
      () => bridge.state.companion && bridge.state.companion.connected === false,
      { label: 'WebRTC disconnect state' }
    );
    assert.match(bridge.state.companion.lastError, /WebRTC selected/);
    await waitFor(() => mock.state.activeValues === 0, { label: 'poll loop stopped' });
    const postsWhileWebrtc = mock.state.posts.length;
    assert.equal(await bridge.connectCompanion(), false);
    await bridge.schedulePush();
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(mock.state.posts.length, postsWhileWebrtc, 'no pushes while WebRTC is selected');

    assert.equal((await register('false')).status, 200);
    await waitFor(
      () => bridge.state.companion && bridge.state.companion.connected === true,
      { label: 'legacy reconnect' }
    );
    await waitFor(() => mock.state.posts.length > postsWhileWebrtc, {
      label: 'reconnect push',
    });
    await waitFor(() => mock.state.activeValues >= 1, { label: 'poll resumed' });

    mock.emitValues([{ type: 'pushScreen', status: 'OK', screen: 'Screen2' }]);
    await waitFor(() => bridge.state.screen === 'Screen2', {
      label: 'event handled after reconnect',
    });
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('setupUsb runs reverse, forward, force-stop and rundirect launch with adb', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-fake-adb-'));
  const logFile = path.join(dir, 'adb.log');
  const fakeAdb = path.join(dir, 'adb');
  fs.writeFileSync(
    fakeAdb,
    `#!/bin/sh
echo "$@" >> "${logFile}"
case "$1" in
  version) echo "Android Debug Bridge version 1.0.41"; exit 0 ;;
  devices) printf 'List of devices attached\\nSERIAL123\\tdevice\\n'; exit 0 ;;
  -s)
    if [ "$3" = "shell" ] && [ "$4" = "am" ] && [ "$5" = "start" ]; then
      echo "Starting: Intent { act=android.intent.action.VIEW }"
    fi
    exit 0 ;;
esac
exit 0
`
  );
  fs.chmodSync(fakeAdb, 0o755);
  const info = setupUsb({ port: 8123, adbPath: fakeAdb });
  assert.equal(info.serial, 'SERIAL123');
  assert.equal(info.companionUrl, 'http://127.0.0.1:8001');
  assert.equal(info.hmacKey, 'emulator');
  const log = fs.readFileSync(logFile, 'utf8').trim().split('\n');
  assert.ok(log.includes('-s SERIAL123 reverse tcp:8123 tcp:8123'), log.join('\n'));
  assert.ok(log.includes('-s SERIAL123 forward tcp:8001 tcp:8001'), log.join('\n'));
  assert.ok(
    log.includes('-s SERIAL123 shell am force-stop edu.mit.appinventor.aicompanion3'),
    log.join('\n')
  );
  assert.ok(
    log.includes(
      '-s SERIAL123 shell am start -a android.intent.action.VIEW -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true'
    ),
    log.join('\n')
  );
});

test('preview bridge rejects cross-origin browser requests and wildcard CORS', async () => {
  const project = copySampleProject();
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    projectId: 'clock',
    port: 0,
    watch: false,
    push: false,
  });
  try {
    await bridge.start();
    const evilHeaders = { Origin: 'http://evil.example' };
    const state = await fetch(`${bridge.url}/preview/state`, { headers: evilHeaders });
    assert.equal(state.status, 403);
    assert.equal(state.headers.get('access-control-allow-origin'), null);

    const yail = await fetch(`${bridge.url}/preview/yail`, { headers: evilHeaders });
    assert.equal(yail.status, 403);

    const screen = await fetch(`${bridge.url}/preview/screen`, {
      method: 'POST',
      headers: { ...evilHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ screen: 'Screen1' }),
    });
    assert.equal(screen.status, 403);
    assert.equal(bridge.state.screen, 'Screen1', 'cross-origin screen switch is rejected');

    const stateSeqBeforeRendezvous = bridge.state.stateSeq;
    const rendezvous = await fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { ...evilHeaders, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key: sha1Hex(bridge.sessionCode),
        ipaddr: '127.0.0.1',
        port: '8001',
      }).toString(),
    });
    assert.equal(rendezvous.status, 403);
    assert.equal(
      bridge.registrations.size,
      0,
      'cross-origin rendezvous must not register a Companion'
    );
    assert.equal(bridge.state.companionRegistration, null);
    assert.equal(bridge.state.stateSeq, stateSeqBeforeRendezvous);
    const rendezvousGet = await fetch(
      `${bridge.url}/rendezvous/${sha1Hex(bridge.sessionCode)}`,
      { headers: evilHeaders }
    );
    assert.equal(rendezvousGet.status, 403);

    // Same-origin browser requests remain usable without wildcard CORS.
    const sameOrigin = await fetch(`${bridge.url}/preview/state`, {
      headers: { Origin: bridge.url },
    });
    assert.equal(sameOrigin.status, 200);
    assert.equal(sameOrigin.headers.get('access-control-allow-origin'), null);
  } finally {
    await bridge.stop();
  }
});

test('preview bridge replaces polling when the companion changes during a poll timer gap', async () => {
  const project = copySampleProject();
  const mock1 = await startMockCompanion({ holdValuesMs: 0 });
  const mock2 = await startMockCompanion({ holdValuesMs: 0 });
  const bridge = createTestBridge(project, mock1);
  try {
    await bridge.start();
    await waitFor(() => mock1.state.posts.length >= 1, { label: 'initial push' });
    await waitFor(() => mock1.state.valuesRequests >= 1, { label: 'old poll request' });
    await waitFor(
      () => Boolean(bridge._pollTimer) && !bridge._pollActive,
      { label: 'old poll timer gap' }
    );
    const oldRequests = mock1.state.valuesRequests;

    bridge._setCompanion(mock2.url, 'emulator');
    assert.equal(bridge._pollTimer, null, 'old poll timer is cleared on target change');
    assert.equal(bridge._pollCompanion, null);

    assert.equal(await bridge.connectCompanion(), true);
    await waitFor(() => mock2.state.posts.length >= 1, { label: 'new companion push' });
    await waitFor(() => mock2.state.valuesRequests >= 1, {
      label: 'new companion value poll',
    });
    assert.equal(bridge.state.companion.url, mock2.url);

    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(mock1.state.valuesRequests, oldRequests, 'old target is not polled again');
  } finally {
    await bridge.stop();
    await mock1.close();
    await mock2.close();
  }
});

test('preview bridge aborts an in-flight poll and polls the replacement companion', async () => {
  const project = copySampleProject();
  const mock1 = await startMockCompanion({ holdValuesMs: 5000 });
  const mock2 = await startMockCompanion({ holdValuesMs: 0 });
  const bridge = createTestBridge(project, mock1);
  try {
    await bridge.start();
    await waitFor(() => mock1.state.posts.length >= 1, { label: 'initial push' });
    await waitFor(() => mock1.state.activeValues >= 1, { label: 'old in-flight poll' });

    bridge._setCompanion(mock2.url, 'emulator');
    await waitFor(() => mock1.state.valuesAborted >= 1, {
      label: 'old in-flight poll aborted',
      timeoutMs: 2000,
    });
    assert.equal(await bridge.connectCompanion(), true);
    await waitFor(() => mock2.state.valuesRequests >= 1, {
      label: 'replacement companion polled',
    });
    assert.equal(mock2.state.maxActiveValues, 1);
    assert.equal(bridge.state.companion.url, mock2.url);
  } finally {
    await bridge.stop();
    await mock1.close();
    await mock2.close();
  }
});

test('preview bridge ignores a stale /_getversion after WebRTC registration', async () => {
  const project = copySampleProject();
  const sessionCode = 'abcabc';
  const mock = await startMockCompanion({
    hmacKey: sessionCode,
    port: 8001,
    resetSeqOnVersion: false,
    holdValuesMs: 500,
    holdVersionMs: 300,
  });
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    lan: true,
    sessionCode,
    watch: false,
    log: () => {},
  });
  const key = sha1Hex(sessionCode);
  const register = (webrtc) =>
    fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key,
        ipaddr: '127.0.0.1',
        port: '8001',
        webrtc,
        version: '2.81',
      }).toString(),
    });
  try {
    await bridge.start();
    assert.equal((await register('false')).status, 200);
    await waitFor(() => mock.state.versions >= 1, { label: 'legacy /_getversion started' });
    assert.equal((await register('true')).status, 200);
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === false &&
        /WebRTC selected/.test(bridge.state.companion.lastError || ''),
      { label: 'WebRTC mismatch state' }
    );

    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.equal(bridge.state.companion.connected, false);
    assert.match(bridge.state.companion.lastError, /WebRTC selected/);
    assert.equal(mock.state.posts.length, 0);
    assert.equal(mock.state.activeValues, 0);

    mock.state.holdVersionMs = 0;
    assert.equal((await register('false')).status, 200);
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        mock.state.posts.length >= 1,
      { label: 'legacy reconnect after mismatch' }
    );
    await waitFor(() => mock.state.activeValues >= 1, { label: 'poll resumed after mismatch' });
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge records WebRTC-first registration as a diagnostic companion state', async () => {
  const project = copySampleProject();
  const sessionCode = 'abcabc';
  const mock = await startMockCompanion({
    hmacKey: sessionCode,
    port: 8001,
    resetSeqOnVersion: false,
    holdValuesMs: 200,
  });
  const bridge = createPreviewBridge({
    scmPath: project.scmPath,
    bkyPath: project.bkyPath,
    packageName: 'com.example.clock.Screen1',
    assetsDir: project.assetsDir,
    port: 0,
    lan: true,
    sessionCode,
    watch: false,
    log: () => {},
  });
  const key = sha1Hex(sessionCode);
  const register = (webrtc) =>
    fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key,
        ipaddr: '127.0.0.1',
        port: '8001',
        webrtc,
        version: '2.81',
      }).toString(),
    });
  try {
    await bridge.start();
    assert.equal((await register('true')).status, 200);
    await waitFor(
      () => bridge.state.companion && /WebRTC selected/.test(bridge.state.companion.lastError || ''),
      { label: 'WebRTC-first diagnostic state' }
    );
    assert.equal(bridge.state.companion.connected, false);
    assert.equal(bridge.state.companion.url, 'http://127.0.0.1:8001');
    assert.equal(mock.state.posts.length, 0);

    assert.equal((await register('false')).status, 200);
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.connected === true &&
        mock.state.posts.length >= 1,
      { label: 'legacy connect after WebRTC-first registration' }
    );
    await waitFor(() => mock.state.activeValues >= 1, { label: 'poll after WebRTC-first' });
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge serializes a screen switch behind an in-flight build', async () => {
  const project = copySampleProject();
  addSecondScreen(project.project);
  const mock = await startMockCompanion({
    resetSeqOnVersion: false,
    holdValuesMs: 5000,
  });
  const bridge = createTestBridge(project, mock);
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });

    let releaseSlowBuild;
    let markSlowStarted;
    const slowStarted = new Promise((resolve) => {
      markSlowStarted = resolve;
    });
    let slowArmed = true;
    const originalBuild = bridge._doBuild.bind(bridge);
    bridge._doBuild = async function () {
      if (slowArmed && this.screen === 'Screen1') {
        slowArmed = false;
        const result = await originalBuild();
        markSlowStarted();
        await new Promise((resolve) => {
          releaseSlowBuild = resolve;
        });
        return result;
      }
      return originalBuild();
    };
    const pushRecords = [];
    const originalPush = bridge._pushCurrent.bind(bridge);
    bridge._pushCurrent = async function (signal) {
      const match = /\(call-Initialize-of-components '([A-Za-z0-9_]+)/.exec(bridge.yail);
      pushRecords.push({ screen: bridge.screen, form: match ? match[1] : null });
      return originalPush(signal);
    };

    const buildPromise = bridge.rebuild();
    await slowStarted;
    const switchPromise = bridge.switchScreen('Screen2');
    await new Promise((resolve) => setTimeout(resolve, 50));
    releaseSlowBuild();
    await Promise.all([buildPromise, switchPromise]);
    await waitFor(() => mock.state.posts.length >= 3, { label: 'serialized pushes' });

    assert.ok(pushRecords.length >= 2);
    for (const record of pushRecords) {
      assert.equal(record.screen, record.form, 'YAIL form matches the active screen');
    }
    assert.equal(pushRecords[pushRecords.length - 1].screen, 'Screen2');
    assert.equal(bridge.state.screen, 'Screen2');
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge retries a dropped first push with the macro preamble', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion();
  mock.state.failNextNewblocks = true;
  const bridge = createTestBridge(project, mock);
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, {
      label: 'automatic retry of dropped first push',
    });
    assert.match(mock.state.posts[0].code, /define-syntax protect-enum/);
    assert.equal(mock.state.posts[0].seq, 1);
    await waitFor(
      () => bridge.state.lastPush && bridge.state.lastPush.ok === true,
      { label: 'first push success after retry' }
    );
    assert.equal(mock.state.errors.length, 0, mock.state.errors.join('; '));
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge stop awaits an in-flight rebuild without recreating watchers or YAIL sessions', async () => {
  const project = copySampleProject();
  const bridge = createTestBridge(project, null, { watch: true, push: false });
  try {
    await bridge.start();
    let releaseBuild;
    let markStarted;
    const started = new Promise((resolve) => {
      markStarted = resolve;
    });
    let armed = true;
    const originalBuild = bridge._doBuild.bind(bridge);
    bridge._doBuild = async function () {
      if (armed) {
        armed = false;
        markStarted();
        await new Promise((resolve) => {
          releaseBuild = resolve;
        });
      }
      return originalBuild();
    };
    const revisionBefore = bridge.state.revision;
    const rebuildPromise = bridge.rebuild();
    await started;
    const stopPromise = bridge.stop();
    assert.equal(bridge._stopped, true);
    releaseBuild();
    await Promise.all([stopPromise, rebuildPromise]);

    assert.equal(bridge._assetWatcher, null);
    assert.equal(bridge._watchers.length, 0);
    assert.equal(bridge._yailSession, null);
    assert.equal(bridge.state.revision, revisionBefore);
  } finally {
    await bridge.stop();
  }
});

test('preview bridge failed start on a busy port cleans up watchers and sessions', async () => {
  const blocker = http.createServer();
  await new Promise((resolve, reject) => {
    blocker.once('error', reject);
    blocker.listen(0, '127.0.0.1', resolve);
  });
  const port = blocker.address().port;
  const project = copySampleProject();
  const bridge = createTestBridge(project, null, { watch: true, push: false, port });
  try {
    await assert.rejects(bridge.start(), /EADDRINUSE/);
    assert.equal(bridge._assetWatcher, null);
    assert.equal(bridge._watchers.length, 0);
    assert.equal(bridge._yailSession, null);
    assert.equal(bridge.server, null);
    assert.equal(bridge._heartbeatTimer, null);
  } finally {
    await bridge.stop();
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('preview bridge stop aborts a held /_newblocks push promptly', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion();
  const bridge = createTestBridge(project, mock);
  try {
    await bridge.start();
    await waitFor(() => mock.state.posts.length >= 1, { label: 'initial push' });
    mock.state.holdNewblocksMs = 5000;
    const pushPromise = bridge.schedulePush();
    await waitFor(() => mock.state.activeNewblocks >= 1, { label: 'held /_newblocks' });
    const started = Date.now();
    await bridge.stop();
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 2000, `stop() took ${elapsed}ms`);
    await waitFor(() => mock.state.newblocksAborted >= 1, {
      label: 'held /_newblocks aborted',
      timeoutMs: 2000,
      intervalMs: 20,
    });
    await pushPromise;
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview state projections reject prototype keys and use safe objects', async () => {
  const project = copySampleProject();
  const bridge = createTestBridge(project, null, { push: false });
  try {
    await bridge.start();
    for (const field of [
      '__proto__.polluted',
      'constructor.prototype.polluted',
      'screen,prototype.polluted',
    ]) {
      const res = await fetch(
        `${bridge.url}/preview/state?fields=${encodeURIComponent(field)}`
      );
      assert.equal(res.status, 400, field);
    }
    const poll = await fetch(
      `${bridge.url}/preview/poll?since=0&timeout=0&fields=__proto__.polluted`
    );
    assert.equal(poll.status, 400);
    assert.throws(
      () => bridge.getProjectedState(['__proto__.polluted']),
      /Invalid state field/
    );
    assert.equal(Object.prototype.polluted, undefined);

    const projected = bridge.getProjectedState(['screen', 'companion.connected']);
    assert.equal(Object.getPrototypeOf(projected), null);
    assert.equal(Object.getPrototypeOf(projected.companion), null);
    assert.deepEqual(Object.keys(projected).sort(), ['companion', 'screen']);
    assert.ok('connected' in projected.companion);
  } finally {
    await bridge.stop();
  }
});

test('preview bridge rejects symlinked assets that resolve outside assetsDir', async () => {
  const project = copySampleProject();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-asset-outside-'));
  const secret = path.join(outside, 'secret.txt');
  fs.writeFileSync(secret, 'outside-secret');
  const symlinkPath = path.join(project.assetsDir, 'escape.txt');
  fs.symlinkSync(secret, symlinkPath, 'file');
  const bridge = createTestBridge(project, null, { push: false });
  const realpathCalls = [];
  const readCalls = [];
  const realRealpathSync = fs.realpathSync;
  const originalReadMethods = new Map();
  for (const name of ['createReadStream', 'readFileSync', 'readFile', 'openSync', 'open']) {
    originalReadMethods.set(name, fs[name]);
    fs[name] = function (...args) {
      const target = args[0];
      if (typeof target === 'string' || Buffer.isBuffer(target)) {
        readCalls.push({ method: name, path: path.resolve(String(target)) });
      }
      return originalReadMethods.get(name).apply(fs, args);
    };
  }
  fs.realpathSync = function (...args) {
    if (typeof args[0] === 'string') {
      realpathCalls.push(path.resolve(args[0]));
    }
    return realRealpathSync.apply(fs, args);
  };
  try {
    await bridge.start();
    const resolvedSymlinkPath = path.resolve(symlinkPath);
    const resolvedSecret = path.resolve(secret);
    const realRoot = realRealpathSync(project.assetsDir);
    const realSecret = realRealpathSync(secret);
    assert.ok(
      path.relative(realRoot, realSecret).startsWith(`..${path.sep}`),
      'fixture symlink resolves outside the assets root via realpath'
    );
    realpathCalls.length = 0;
    readCalls.length = 0;
    const direct = await fetch(`${bridge.url}/assets/escape.txt`);
    assert.equal(direct.status, 403);
    assert.ok(!(await direct.text()).includes('outside-secret'));
    const ode = await fetch(`${bridge.url}/ode/download/file/clock/escape.txt`);
    assert.equal(ode.status, 403);
    assert.ok(
      realpathCalls.includes(path.resolve(project.assetsDir)),
      'realpath comparison checked the assets root'
    );
    assert.ok(
      realpathCalls.includes(resolvedSymlinkPath),
      'realpath comparison resolved the requested symlink target'
    );
    assert.deepEqual(
      readCalls.filter(
        (call) => call.path === resolvedSecret || call.path === resolvedSymlinkPath
      ),
      [],
      'rejected symlink and its outside target are never read'
    );
  } finally {
    fs.realpathSync = realRealpathSync;
    for (const [name, original] of originalReadMethods) {
      fs[name] = original;
    }
    await bridge.stop();
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('preview bridge maps oversized /rendezvous request bodies to 413', async () => {
  const project = copySampleProject();
  const bridge = createTestBridge(project, null, { push: false });
  try {
    await bridge.start();
    const response = await fetch(`${bridge.url}/rendezvous/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `key=${'a'.repeat(70 * 1024)}`,
    });
    assert.equal(response.status, 413);
    const payload = await response.json();
    assert.match(payload.error, /too large/i);
    assert.equal(bridge.registrations.size, 0);
    // The handler must survive the oversized request and keep serving.
    const state = await fetch(`${bridge.url}/preview/state`);
    assert.equal(state.status, 200);
  } finally {
    await bridge.stop();
  }
});

test('readBody maps oversized bodies to 413 so handlers can still respond', async () => {
  const server = http.createServer(async (req, res) => {
    try {
      await readBody(req, 1024);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'text/plain' });
      res.end(err.message);
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const port = server.address().port;
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      body: 'x'.repeat(4096),
    });
    assert.equal(response.status, 413);
    assert.match(await response.text(), /too large/i);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  }
});

test('preview bridge treats non-OK /_values responses as unhealthy', async () => {
  const project = copySampleProject();
  const mock = await startMockCompanion({ holdValuesMs: 0 });
  const bridge = createTestBridge(project, mock);
  try {
    await bridge.start();
    await waitFor(
      () => bridge.state.companion && bridge.state.companion.pollHealthy === true,
      { label: 'initial healthy poll' }
    );
    mock.state.nextValuesPayload = {
      status: 'BAD',
      message: 'Security Error: Invalid MAC',
    };
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.pollHealthy === false &&
        /Invalid MAC/.test(bridge.state.companion.lastPollError || ''),
      { label: 'BAD /_values marks poll unhealthy' }
    );
    await waitFor(
      () =>
        bridge.state.companion &&
        bridge.state.companion.pollHealthy === true &&
        bridge.state.companion.lastPollError === null,
      { label: 'poll health recovers after BAD response' }
    );
  } finally {
    await bridge.stop();
    await mock.close();
  }
});

test('preview bridge generates session codes without Math.random and tolerates closed poll waiters', async () => {
  const project = copySampleProject();
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random must not be used for session codes');
  };
  let bridge;
  try {
    bridge = new PreviewBridge({
      scmPath: project.scmPath,
      bkyPath: project.bkyPath,
      packageName: 'com.example.clock.Screen1',
      watch: false,
      push: false,
    });
  } finally {
    Math.random = originalRandom;
  }
  assert.match(bridge.sessionCode, /^[a-z]{6}$/);
  assert.equal(bridge.expectedRendezvousKey, sha1Hex(bridge.sessionCode));
  try {
    bridge._pollWaiters.add({
      since: -1,
      timer: null,
      resolve: () => {
        throw new Error('response already closed');
      },
    });
    bridge.state.stateSeq++;
    assert.doesNotThrow(() => bridge._notify());
    assert.equal(bridge._pollWaiters.size, 0);
  } finally {
    await bridge.stop();
  }
});
