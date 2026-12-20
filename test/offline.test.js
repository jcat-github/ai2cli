'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');
const { generateYail } = require('../src/generate');

test('jsdom YAIL generation performs no Node network I/O', async () => {
  const calls = [];
  const originals = {
    netConnect: net.connect,
    netCreateConnection: net.createConnection,
    httpRequest: http.request,
    httpsRequest: https.request,
    dnsLookup: dns.lookup,
    fetch: global.fetch,
  };
  const block = (name) => () => {
    calls.push(name);
    throw new Error(`network access attempted: ${name}`);
  };
  net.connect = block('net.connect');
  net.createConnection = block('net.createConnection');
  http.request = block('http.request');
  https.request = block('https.request');
  dns.lookup = block('dns.lookup');
  global.fetch = block('fetch');
  try {
    const fixtures = path.join(__dirname, 'fixtures', 'upstream');
    const result = await generateYail({
      scmPath: path.join(fixtures, 'clock', 'Screen1.scm'),
      bkyPath: path.join(fixtures, 'clock', 'Screen1.bky'),
      packageName: 'fakepackagename',
      runtime: 'jsdom',
    });
    assert.match(result.code, /\(define-form fakepackagename Screen1/);
  } finally {
    net.connect = originals.netConnect;
    net.createConnection = originals.netCreateConnection;
    http.request = originals.httpRequest;
    https.request = originals.httpsRequest;
    dns.lookup = originals.dnsLookup;
    global.fetch = originals.fetch;
  }
  assert.deepEqual(calls, []);
});
