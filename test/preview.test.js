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

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function startMockCompanion({ hmacKey = 'emulator' } = {}) {
  const state = {
    versions: 0,
    posts: [],
    puts: [],
    assets: new Map(),
    seq: 1,
    lastValuesPoll: 0,
    errors: [],
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/_getversion') {
        state.versions++;
        state.seq = 1;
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
        await readRequestBody(req);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'OK', values: [] }));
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
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        state,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
          }),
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
