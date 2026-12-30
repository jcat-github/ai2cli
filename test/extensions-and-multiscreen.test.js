'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const { createZip, readZip } = require('../src/zip');
const { parseScm } = require('../src/scm');
const { hmacSha1Hex, loadCompanionExtensions } = require('../src/preview-companion');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const SAMPLE = path.join(ROOT, 'examples', 'sample-project');
const SCREEN_DIR = path.join('src', 'com', 'example', 'clock');

const EXT_PACKAGE = 'com.example.synth';
const EXT_DESCRIPTOR = {
  name: 'SyntheticExt',
  type: `${EXT_PACKAGE}.SyntheticExt`,
  version: '1',
  external: 'true',
  categoryString: 'EXTENSION',
  nonVisible: 'true',
  iconName: '',
  helpString: 'Synthetic extension used by ai2cli tests.',
  properties: [
    { name: 'Label', editorType: 'string', defaultValue: '' },
    { name: 'Icon', editorType: 'asset', defaultValue: '' },
  ],
  blockProperties: [
    {
      name: 'Label',
      rw: 'read-write',
      deprecated: 'false',
      type: 'text',
      category: 'Behavior',
      description: 'Label shown by the synthetic extension.',
    },
  ],
  events: [
    {
      name: 'OnPing',
      deprecated: 'false',
      description: 'Fired when the synthetic extension pings.',
      params: [{ name: 'message', type: 'text' }],
    },
  ],
  methods: [
    {
      name: 'Notify',
      deprecated: 'false',
      description: 'Sends a notice through the synthetic extension.',
      params: [{ name: 'message', type: 'text' }],
    },
  ],
};

function tempDir(t, prefix = 'ai2cli-ext-ms-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function copySampleProject(dir) {
  fs.cpSync(SAMPLE, dir, { recursive: true });
  fs.rmSync(path.join(dir, SCREEN_DIR, 'Screen1.yail'), { force: true });
  return dir;
}

function createSyntheticAix(aixPath) {
  const files = [
    {
      name: `${EXT_PACKAGE}/components.json`,
      data: JSON.stringify([EXT_DESCRIPTOR], null, 2),
    },
    {
      name: `${EXT_PACKAGE}/component.json`,
      data: JSON.stringify(EXT_DESCRIPTOR, null, 2),
    },
    {
      name: `${EXT_PACKAGE}/extension.properties`,
      data: 'type=external\n',
    },
    {
      name: `${EXT_PACKAGE}/classes.jar`,
      data: Buffer.from('synthetic-extension-classes', 'utf8'),
    },
    {
      name: `${EXT_PACKAGE}/files/AndroidRuntime.jar`,
      data: Buffer.from('synthetic-android-runtime', 'utf8'),
    },
  ];
  fs.writeFileSync(aixPath, createZip(files));
  return aixPath;
}

function addExtensionComponent(project, { screenName = 'Screen1' } = {}) {
  const scmPath = path.join(project, SCREEN_DIR, `${screenName}.scm`);
  const bkyPath = path.join(project, SCREEN_DIR, `${screenName}.bky`);
  const parsed = parseScm(fs.readFileSync(scmPath, 'utf8'));
  parsed.formObject.Properties.$Components.push({
    $Name: 'SyntheticExt1',
    $Type: 'SyntheticExt',
    $Version: '1',
    Uuid: '2000000001',
    Label: 'hello',
    Icon: 'icon.png',
  });
  fs.writeFileSync(
    scmPath,
    '#|\n$JSON\n' + JSON.stringify(parsed.formObject) + '\n|#',
    'utf8'
  );
  fs.mkdirSync(path.join(project, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(project, 'assets', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const extensionBlocks = [
    '<block type="component_event" id="extEvent" x="900" y="40">',
    '  <mutation component_type="SyntheticExt" is_generic="false" instance_name="SyntheticExt1" event_name="OnPing"></mutation>',
    '  <field name="COMPONENT_SELECTOR">SyntheticExt1</field>',
    '  <statement name="DO">',
    '    <block type="component_method" id="extMethod">',
    '      <mutation component_type="SyntheticExt" is_generic="false" instance_name="SyntheticExt1" method_name="Notify"></mutation>',
    '      <field name="COMPONENT_SELECTOR">SyntheticExt1</field>',
    '      <value name="ARG0"><block type="text" id="extArg"><field name="TEXT">ping</field></block></value>',
    '      <next>',
    '        <block type="component_set_get" id="extSet">',
    '          <mutation component_type="SyntheticExt" is_generic="false" instance_name="SyntheticExt1" set_or_get="set" property_name="Label"></mutation>',
    '          <field name="COMPONENT_SELECTOR">SyntheticExt1</field>',
    '          <field name="PROP">Label</field>',
    '          <value name="VALUE"><block type="text" id="extValue"><field name="TEXT">ok</field></block></value>',
    '        </block>',
    '      </next>',
    '    </block>',
    '  </statement>',
    '</block>',
  ].join('\n');
  const bky = fs.readFileSync(bkyPath, 'utf8');
  const closeIndex = bky.lastIndexOf('</xml>');
  fs.writeFileSync(
    bkyPath,
    bky.slice(0, closeIndex) + extensionBlocks + '\n' + bky.slice(closeIndex),
    'utf8'
  );
}

function addSecondScreen(project) {
  const screen = {
    YaVersion: '76',
    Source: 'Form',
    Properties: {
      $Name: 'Screen2',
      $Type: 'Form',
      $Version: '10',
      Uuid: '0',
      Title: 'Second Screen',
      $Components: [
        {
          $Name: 'SecondButton',
          $Type: 'Button',
          $Version: '8',
          Uuid: '2000000002',
          Text: 'Second',
        },
      ],
    },
  };
  fs.writeFileSync(
    path.join(project, SCREEN_DIR, 'Screen2.scm'),
    '#|\n$JSON\n' + JSON.stringify(screen) + '\n|#',
    'utf8'
  );
  const bky = [
    '<xml xmlns="https://developers.google.com/blockly/xml">',
    '  <block type="component_event" id="secondEvent" x="40" y="40">',
    '    <mutation component_type="Button" is_generic="false" instance_name="SecondButton" event_name="Click"></mutation>',
    '    <field name="COMPONENT_SELECTOR">SecondButton</field>',
    '    <statement name="DO"></statement>',
    '  </block>',
    '</xml>',
  ].join('\n');
  fs.writeFileSync(path.join(project, SCREEN_DIR, 'Screen2.bky'), bky, 'utf8');
}

function setMainScreen(project, screenName) {
  const propsPath = path.join(project, 'youngandroidproject', 'project.properties');
  const text = fs.readFileSync(propsPath, 'utf8');
  const updated = text.replace(
    /^main=.*$/m,
    `main=com.example.clock.${screenName}`
  );
  fs.writeFileSync(propsPath, updated, 'utf8');
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function startMockCompanion({ hmacKey = 'emulator' } = {}) {
  const state = {
    versions: 0,
    seq: 1,
    posts: [],
    puts: [],
    assets: new Map(),
    extensionCalls: [],
    events: [],
    valuesQueue: [],
    valuesPolls: 0,
    errors: [],
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/_getversion') {
        state.versions++;
        state.seq = 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            version: '2.81',
            fingerprint: 'mock-fingerprint',
            installer: 'test',
            package: 'edu.mit.appinventor.aicompanion3',
            fqcn: true,
          })
        );
        return;
      }
      if (req.method === 'GET' && url.pathname === '/_extensions') {
        const extensions = url.searchParams.get('extensions');
        state.extensionCalls.push(extensions);
        state.events.push({ type: 'extensions', extensions });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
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
        const post = { seq: Number(seq), blockid, code };
        state.posts.push(post);
        state.events.push({ type: 'newblocks', post });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'OK',
            values: [],
          })
        );
        return;
      }
      if (req.method === 'POST' && url.pathname === '/_values') {
        state.valuesPolls++;
        await readRequestBody(req);
        const values = state.valuesQueue.splice(0, state.valuesQueue.length);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'OK', values }));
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
        state.events.push({ type: 'put', filename });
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
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
      }),
  };
}

function startExtensionServer(respond) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/_extensions') {
      const extensions = url.searchParams.get('extensions');
      requests.push(extensions);
      try {
        const reply = await respond(extensions);
        if (res.destroyed || res.writableEnded) {
          return;
        }
        res.writeHead(reply.status || 200, { 'Content-Type': 'text/plain' });
        res.end(reply.body === undefined ? '' : reply.body);
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
        }
        res.end(String(err && err.message ? err.message : err));
      }
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        requests,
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

async function waitFor(predicate, { timeoutMs = 20000, intervalMs = 50, label = 'condition' } = {}) {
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function httpJson(url, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      {
        method,
        headers: body
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (_) {
            // Leave json null for non-JSON endpoints.
          }
          resolve({ status: res.statusCode, text, json });
        });
      }
    );
    req.on('error', reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

test('add-extension unpacks a synthetic .aix, hydrates descriptors, and preserves assets on export', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(path.join(tmp, 'project'));
  const aix = createSyntheticAix(path.join(tmp, 'SyntheticExt.aix'));
  addExtensionComponent(project);
  addSecondScreen(project);

  const added = runCli(['add-extension', aix, '--root', project]);
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /com\.example\.synth/);

  const extDir = path.join(project, 'assets', 'external_comps', EXT_PACKAGE);
  assert.ok(fs.existsSync(path.join(extDir, 'components.json')));
  assert.ok(fs.existsSync(path.join(extDir, 'classes.jar')));
  assert.ok(fs.existsSync(path.join(extDir, 'files', 'AndroidRuntime.jar')));

  const described = runCli(['describe', 'SyntheticExt', '--root', project]);
  assert.equal(described.status, 0, described.stderr);
  assert.match(described.stdout, /^SyntheticExt\s+\$Version 1$/m);
  assert.match(described.stdout, /runtime type: com\.example\.synth\.SyntheticExt/);
  assert.match(described.stdout, /OnPing\(message: text\)/);
  assert.match(described.stdout, /Notify\(message: text\)/);
  assert.match(described.stdout, /component_type="SyntheticExt"/);

  const linted = runCli(['lint', project]);
  assert.equal(linted.status, 0, linted.stderr);
  assert.match(linted.stdout, /Lint OK/);

  const validated = runCli(['validate', project]);
  assert.equal(validated.status, 0, validated.stderr);
  assert.match(validated.stdout, /Validation OK/);
  assert.match(validated.stdout, /1 reference\(s\)/);

  const outYail = path.join(tmp, 'Screen1.yail');
  const generated = runCli(['generate-yail', project, '--out', outYail]);
  assert.equal(generated.status, 0, generated.stderr);
  const yail = fs.readFileSync(outYail, 'utf8');
  assert.match(yail, /\(add-component Screen1 com\.example\.synth\.SyntheticExt SyntheticExt1/);
  assert.match(yail, /\(define-event SyntheticExt1 OnPing/);
  assert.match(yail, /set-and-coerce-property! 'SyntheticExt1 'Label "ok"/);

  const aia = path.join(tmp, 'project.aia');
  const exported = runCli(['export', project, '--out', aia]);
  assert.equal(exported.status, 0, exported.stderr);
  const entries = new Map(
    readZip(fs.readFileSync(aia))
      .filter((entry) => !entry.isDirectory)
      .map((entry) => [entry.name, entry.data])
  );
  assert.ok(entries.has(`assets/external_comps/${EXT_PACKAGE}/components.json`));
  assert.ok(entries.has(`assets/external_comps/${EXT_PACKAGE}/classes.jar`));
  assert.ok(entries.has(`assets/external_comps/${EXT_PACKAGE}/files/AndroidRuntime.jar`));
  assert.ok(entries.has('assets/icon.png'));
});

test('add-extension rejects archives missing a descriptor or runtime jar', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(path.join(tmp, 'project'));

  const missingDescriptor = path.join(tmp, 'no-descriptor.aix');
  fs.writeFileSync(
    missingDescriptor,
    createZip([{ name: `${EXT_PACKAGE}/classes.jar`, data: Buffer.from('jar') }])
  );
  const noDescriptor = runCli(['add-extension', missingDescriptor, '--root', project]);
  assert.notEqual(noDescriptor.status, 0);
  assert.match(noDescriptor.stderr, /components\.json or component\.json/);

  const missingJar = path.join(tmp, 'no-jar.aix');
  fs.writeFileSync(
    missingJar,
    createZip([
      {
        name: `${EXT_PACKAGE}/components.json`,
        data: JSON.stringify([EXT_DESCRIPTOR]),
      },
    ])
  );
  const noJar = runCli(['add-extension', missingJar, '--root', project]);
  assert.notEqual(noJar.status, 0);
  assert.match(noJar.stderr, /classes\.jar or AndroidRuntime\.jar/);
});

test('add-extension stages extraction and preserves the previous extension on failure', (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(path.join(tmp, 'project'));
  const goodAix = createSyntheticAix(path.join(tmp, 'good.aix'));
  const added = runCli(['add-extension', goodAix, '--root', project]);
  assert.equal(added.status, 0, added.stderr);

  const targetDir = path.join(project, 'assets', 'external_comps', EXT_PACKAGE);
  const marker = path.join(targetDir, 'marker.txt');
  fs.writeFileSync(marker, 'keep-me');

  // classes.jar and classes.jar/evil.txt cannot both be extracted: the second
  // entry needs classes.jar to be a directory. This fails after earlier
  // entries were written, so it exercises staging/rollback.
  const baseEntries = readZip(fs.readFileSync(goodAix))
    .filter((entry) => !entry.isDirectory)
    .map((entry) => ({ name: entry.name, data: entry.data }));
  const conflictAix = path.join(tmp, 'conflict.aix');
  fs.writeFileSync(
    conflictAix,
    createZip([...baseEntries, { name: `${EXT_PACKAGE}/classes.jar/evil.txt`, data: 'evil' }])
  );

  const failed = runCli(['add-extension', conflictAix, '--root', project]);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Failed to unpack extension archive/);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'keep-me');
  assert.ok(fs.existsSync(path.join(targetDir, 'classes.jar')));
  assert.deepEqual(
    fs
      .readdirSync(path.join(project, 'assets', 'external_comps'))
      .filter((name) => name.startsWith('.')),
    [],
    'failed extraction must clean up staging/backup directories'
  );

  // A failed first install leaves no package directory behind.
  const freshProject = copySampleProject(path.join(tmp, 'fresh-project'));
  const freshFailed = runCli(['add-extension', conflictAix, '--root', freshProject]);
  assert.notEqual(freshFailed.status, 0);
  assert.equal(
    fs.existsSync(path.join(freshProject, 'assets', 'external_comps', EXT_PACKAGE)),
    false
  );

  // Retrying the valid archive still replaces the preserved extension.
  const retried = runCli(['add-extension', goodAix, '--root', project]);
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(fs.existsSync(marker), false);
  assert.ok(fs.existsSync(path.join(targetDir, 'components.json')));
});

test('preview CLI supports multi-screen switching, extension loading, and live Companion screen updates', async (t) => {
  const tmp = tempDir(t);
  const project = copySampleProject(path.join(tmp, 'project'));
  const aix = createSyntheticAix(path.join(tmp, 'SyntheticExt.aix'));
  addSecondScreen(project);
  setMainScreen(project, 'Screen2');
  addExtensionComponent(project, { screenName: 'Screen1' });

  const added = runCli(['add-extension', aix, '--root', project]);
  assert.equal(added.status, 0, added.stderr);

  const mock = await startMockCompanion();
  const port = await getFreePort();
  const child = spawn(
    process.execPath,
    [BIN, 'preview', project, '--port', String(port), '--companion-url', mock.url],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk.toString('utf8');
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 3000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    await mock.close();
  });

  const stateUrl = `http://127.0.0.1:${port}/preview/state`;
  await waitFor(
    () => {
      try {
        return mock.state.posts.length >= 1;
      } catch (_) {
        return false;
      }
    },
    { label: `initial Companion push\n${logs}` }
  );
  const initial = await httpJson(stateUrl);
  assert.equal(initial.status, 200);
  // Default screen comes from project.properties main (Screen2), not a hardcoded Screen1.
  assert.equal(initial.json.screen, 'Screen2');
  assert.equal(initial.json.formName, 'Screen2');
  assert.deepEqual(initial.json.screens, ['Screen1', 'Screen2']);

  const putNames = mock.state.puts.map((entry) => entry.filename);
  assert.ok(putNames.includes(`external_comps/${EXT_PACKAGE}/components.json`), putNames.join(','));
  assert.ok(putNames.includes(`external_comps/${EXT_PACKAGE}/classes.jar`), putNames.join(','));
  assert.ok(putNames.includes(`external_comps/${EXT_PACKAGE}/files/AndroidRuntime.jar`));

  assert.ok(mock.state.extensionCalls.length >= 1, 'expected /_extensions call');
  assert.match(mock.state.extensionCalls[0], /com\.example\.synth\.SyntheticExt/);
  const extensionEventIndex = mock.state.events.findIndex(
    (event) => event.type === 'extensions'
  );
  const firstNewblocksIndex = mock.state.events.findIndex(
    (event) => event.type === 'newblocks'
  );
  assert.ok(
    extensionEventIndex !== -1 && extensionEventIndex < firstNewblocksIndex,
    JSON.stringify(mock.state.events.map((event) => event.type))
  );
  assert.ok(
    mock.state.events
      .slice(0, extensionEventIndex)
      .filter((event) => event.type === 'put')
      .some((event) => event.filename.startsWith(`external_comps/${EXT_PACKAGE}/`))
  );

  const switched = await httpJson(`http://127.0.0.1:${port}/preview/screen`, {
    method: 'POST',
    body: JSON.stringify({ screen: 'Screen1' }),
  });
  assert.equal(switched.status, 200);
  assert.equal(switched.json.screen, 'Screen1');
  await waitFor(
    () => {
      const last = mock.state.posts[mock.state.posts.length - 1];
      return last && last.code.includes('SyntheticExt1') ? last : null;
    },
    { label: 'Screen1 push after switch' }
  );
  const afterSwitch = await httpJson(stateUrl);
  assert.equal(afterSwitch.json.screen, 'Screen1');
  assert.equal(afterSwitch.json.formName, 'Screen1');
  assert.equal(afterSwitch.json.packageName, 'com.example.clock.Screen1');
  const screen1Code = mock.state.posts[mock.state.posts.length - 1].code;
  assert.match(screen1Code, /\(clear-current-form\)/);
  assert.match(screen1Code, /\(add-component Screen1 com\.example\.synth\.SyntheticExt SyntheticExt1/);

  // Editing the active screen file reloads and pushes the edited screen.
  const revisionBeforeEdit = afterSwitch.json.revision;
  const screen1ScmPath = path.join(project, SCREEN_DIR, 'Screen1.scm');
  const parsed = parseScm(fs.readFileSync(screen1ScmPath, 'utf8'));
  parsed.formObject.Properties.Title = 'Edited Screen One';
  fs.writeFileSync(
    screen1ScmPath,
    '#|\n$JSON\n' + JSON.stringify(parsed.formObject) + '\n|#',
    'utf8'
  );
  await waitFor(
    () => {
      const last = mock.state.posts[mock.state.posts.length - 1];
      return last && last.code.includes('Edited Screen One') ? last : null;
    },
    { label: `live edit push\n${logs}` }
  );
  const afterEdit = await httpJson(stateUrl);
  assert.ok(afterEdit.json.revision > revisionBeforeEdit);

  // Companion /_values pushScreen/popScreen return values drive screen switches.
  mock.state.valuesQueue.push({ type: 'pushScreen', status: 'OK', screen: 'Screen2' });
  await waitFor(
    () => {
      const last = mock.state.posts[mock.state.posts.length - 1];
      return last && last.code.includes('SecondButton') ? last : null;
    },
    { label: 'Companion pushScreen switch' }
  );
  const afterPushScreen = await httpJson(stateUrl);
  assert.equal(afterPushScreen.json.screen, 'Screen2');
  assert.equal(afterPushScreen.json.formName, 'Screen2');

  mock.state.valuesQueue.push({ type: 'popScreen', status: 'OK' });
  await waitFor(
    () => {
      const last = mock.state.posts[mock.state.posts.length - 1];
      return last && last.code.includes('SyntheticExt1') ? last : null;
    },
    { label: 'Companion popScreen switch' }
  );
  const afterPopScreen = await httpJson(stateUrl);
  assert.equal(afterPopScreen.json.screen, 'Screen1');
  assert.equal(afterPopScreen.json.formName, 'Screen1');
  assert.deepEqual(mock.state.errors, []);

  // Invalid screen requests fail cleanly.
  const badScreen = await httpJson(`http://127.0.0.1:${port}/preview/screen`, {
    method: 'POST',
    body: JSON.stringify({ screen: 'Not A Screen' }),
  });
  assert.equal(badScreen.status, 400);
  const missingScreen = await httpJson(`http://127.0.0.1:${port}/preview/screen`, {
    method: 'POST',
    body: JSON.stringify({ screen: 'DoesNotExist' }),
  });
  assert.equal(missingScreen.status, 404);
});

test('preview /_extensions accepts the comma extension encoding', async () => {
  const names = ['com.example.synth.SyntheticExt', 'com.example.other.OtherExt'];
  for (const body of ['OK', JSON.stringify({ status: 'OK' }), JSON.stringify({ ok: true })]) {
    const server = await startExtensionServer(() => ({ status: 200, body }));
    try {
      await loadCompanionExtensions(server.url, names);
      assert.deepEqual(server.requests, [names.join(',')]);
    } finally {
      await server.close();
    }
  }
});

test('preview /_extensions falls back to the JSON array encoding when the comma form is rejected', async () => {
  const types = ['com.example.synth.SyntheticExt', 'com.example.other.OtherExt'];
  const packages = ['com.example.synth', 'com.example.other'];
  const commaRejections = [
    { status: 400, body: 'bad request' },
    { status: 200, body: 'NOTOK' },
  ];
  for (const rejection of commaRejections) {
    const server = await startExtensionServer((value) => {
      if (value.startsWith('[')) {
        return { status: 200, body: JSON.stringify({ status: 'OK' }) };
      }
      return rejection;
    });
    try {
      await loadCompanionExtensions(server.url, types, { fallbackNames: packages });
      assert.equal(server.requests.length, 2);
      assert.equal(server.requests[0], types.join(','));
      assert.equal(server.requests[1], JSON.stringify(packages));
    } finally {
      await server.close();
    }
  }
});

test('preview /_extensions reports an error when both encodings are rejected', async () => {
  const server = await startExtensionServer((value) => {
    if (value.startsWith('[')) {
      return { status: 200, body: JSON.stringify({ status: 'BAD', message: 'unsupported' }) };
    }
    return { status: 400, body: 'bad request' };
  });
  try {
    await assert.rejects(
      loadCompanionExtensions(
        server.url,
        ['com.example.synth.SyntheticExt'],
        { fallbackNames: ['com.example.synth'] }
      ),
      /Companion \/_extensions failed for com\.example\.synth\.SyntheticExt: HTTP 200/
    );
    assert.deepEqual(server.requests, [
      'com.example.synth.SyntheticExt',
      JSON.stringify(['com.example.synth']),
    ]);
  } finally {
    await server.close();
  }
});
