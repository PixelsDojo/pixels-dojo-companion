#!/usr/bin/env node
/**
 * Coexistence tests: companion hooks must chain other extensions' wrappers
 * whether those wrappers were installed before or after us.
 *
 * Run: node tests/coexist-hooks.test.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const coexist = require(path.join(__dirname, '..', 'extension', 'coexist-hooks.js'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('✓', name);
    passed++;
  } catch (err) {
    console.error('✗', name);
    console.error(' ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function makeEnv() {
  const calls = [];

  function NativeFetch(resource, options) {
    calls.push({ kind: 'native-fetch', resource, options });
    return Promise.resolve({ ok: true, from: 'native-fetch' });
  }

  function XMLHttpRequest() {
    this.headers = {};
  }
  XMLHttpRequest.prototype.open = function (method, url) {
    this.method = method;
    this.url = url;
    calls.push({ kind: 'native-xhr-open', method, url });
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    this.headers[name] = value;
    calls.push({ kind: 'native-xhr-header', name, value });
  };
  XMLHttpRequest.prototype.send = function (body) {
    calls.push({ kind: 'native-xhr-send', body });
    return 'xhr-sent';
  };

  function WebSocket(url) {
    this.url = url;
    calls.push({ kind: 'native-ws', url });
  }
  WebSocket.prototype.send = function (data) {
    calls.push({ kind: 'native-ws-send', data });
    return 'ws-sent';
  };

  function MessageEvent() {}
  Object.defineProperty(MessageEvent.prototype, 'data', {
    configurable: true,
    enumerable: true,
    get() { return this._data; },
    set(v) { this._data = v; },
  });

  const win = {
    fetch: NativeFetch,
    XMLHttpRequest,
    WebSocket,
    MessageEvent,
  };
  return { win, calls };
}

function wrapFetch(win, label, calls) {
  const prev = win.fetch;
  win.fetch = function otherFetch() {
    calls.push({ kind: label });
    return prev.apply(this, arguments);
  };
}

function wrapXhr(win, label, calls) {
  const proto = win.XMLHttpRequest.prototype;
  ['open', 'setRequestHeader', 'send'].forEach((method) => {
    const prev = proto[method];
    proto[method] = function () {
      calls.push({ kind: label + '-' + method });
      return prev.apply(this, arguments);
    };
  });
}

function wrapWebSocket(win, label, calls) {
  const Prev = win.WebSocket;
  function OtherWS(url, protocols) {
    calls.push({ kind: label, url });
    return new Prev(url, protocols);
  }
  OtherWS.prototype = Prev.prototype;
  OtherWS.CONNECTING = Prev.CONNECTING;
  win.WebSocket = OtherWS;
}

test('chains fetch when another extension wrapped it first', () => {
  const { win, calls } = makeEnv();
  wrapFetch(win, 'other-fetch-before', calls);
  const seen = [];
  coexist.installNetworkHooks(win, {
    onAuth: (auth, url) => seen.push({ auth, url }),
  });
  win.fetch('https://pixels-server.pixels.xyz/v1/game/library', {
    headers: { Authorization: 'Bearer session-token' },
  });
  assert.ok(calls.some(c => c.kind === 'other-fetch-before'), 'previous fetch wrapper should still run');
  assert.ok(calls.some(c => c.kind === 'native-fetch'), 'native fetch should still run');
  assert.strictEqual(seen[0].auth, 'Bearer session-token');
});

test('survives another extension wrapping fetch after us', () => {
  const { win, calls } = makeEnv();
  const seen = [];
  coexist.installNetworkHooks(win, {
    onAuth: (auth) => seen.push(auth),
  });
  wrapFetch(win, 'other-fetch-after', calls);
  coexist.installNetworkHooks(win, {
    onAuth: (auth) => seen.push(auth),
  });
  win.fetch('https://example.test/auth', {
    headers: { Authorization: 'Bearer later' },
  });
  assert.ok(calls.some(c => c.kind === 'other-fetch-after'), 'later wrapper should run');
  assert.ok(calls.some(c => c.kind === 'native-fetch'), 'native fetch should still run');
  assert.ok(seen.includes('Bearer later'), 'companion should still capture auth after re-wrap');
});

test('chains XHR open/send/setRequestHeader when wrapped first', () => {
  const { win, calls } = makeEnv();
  wrapXhr(win, 'other-xhr-before', calls);
  const seen = [];
  coexist.installNetworkHooks(win, {
    onAuth: (auth, url) => seen.push({ auth, url }),
  });
  const xhr = new win.XMLHttpRequest();
  xhr.open('GET', 'https://pixels-server.pixels.xyz/v1/player');
  xhr.setRequestHeader('Authorization', 'Bearer xhr-token');
  const sent = xhr.send('body');
  assert.strictEqual(sent, 'xhr-sent');
  assert.ok(calls.some(c => c.kind === 'other-xhr-before-open'));
  assert.ok(calls.some(c => c.kind === 'other-xhr-before-send'));
  assert.ok(calls.some(c => c.kind === 'native-xhr-open'));
  assert.ok(calls.some(c => c.kind === 'native-xhr-send'));
  assert.strictEqual(seen[0].auth, 'Bearer xhr-token');
});

test('survives another extension wrapping XHR after us', () => {
  const { win, calls } = makeEnv();
  coexist.installNetworkHooks(win, {});
  wrapXhr(win, 'other-xhr-after', calls);
  coexist.installNetworkHooks(win, {});
  const xhr = new win.XMLHttpRequest();
  xhr.open('POST', 'https://example.test/xhr');
  xhr.send('again');
  assert.ok(calls.some(c => c.kind === 'other-xhr-after-open'));
  assert.ok(calls.some(c => c.kind === 'other-xhr-after-send'));
  assert.ok(calls.some(c => c.kind === 'native-xhr-send'));
});

test('does not clobber a pre-existing WebSocket constructor or prototype.send', () => {
  const { win, calls } = makeEnv();
  wrapWebSocket(win, 'other-ws-before', calls);
  const protoSend = win.WebSocket.prototype.send;
  const wrappedSend = function (data) {
    calls.push({ kind: 'other-ws-send-before', data });
    return protoSend.apply(this, arguments);
  };
  win.WebSocket.prototype.send = wrappedSend;
  const CurrentWS = win.WebSocket;
  coexist.installNetworkHooks(win, {});
  assert.strictEqual(win.WebSocket, CurrentWS, 'WebSocket constructor must stay the other extension wrapper');
  assert.strictEqual(win.WebSocket.prototype.send, wrappedSend, 'WebSocket.prototype.send must stay chained');
  const sock = new win.WebSocket('wss://pixels.example/ws');
  sock.send('hello');
  assert.ok(calls.some(c => c.kind === 'other-ws-before'));
  assert.ok(calls.some(c => c.kind === 'native-ws'));
  assert.ok(calls.some(c => c.kind === 'other-ws-send-before'));
  assert.ok(calls.some(c => c.kind === 'native-ws-send'));
});

test('leaves a later WebSocket wrapper intact', () => {
  const { win, calls } = makeEnv();
  coexist.installNetworkHooks(win, {});
  wrapWebSocket(win, 'other-ws-after', calls);
  const CurrentWS = win.WebSocket;
  coexist.installNetworkHooks(win, {});
  assert.strictEqual(win.WebSocket, CurrentWS);
  new win.WebSocket('wss://pixels.example/after');
  assert.ok(calls.some(c => c.kind === 'other-ws-after'));
  assert.ok(calls.some(c => c.kind === 'native-ws'));
});

test('preserves another extension MessageEvent.prototype.data getter', () => {
  const { win } = makeEnv();
  Object.defineProperty(win.MessageEvent.prototype, 'data', {
    configurable: true,
    enumerable: true,
    get() { return this._otherData; },
    set(v) { this._otherData = v; },
  });
  const descBefore = Object.getOwnPropertyDescriptor(win.MessageEvent.prototype, 'data');
  coexist.installNetworkHooks(win, {});
  const descAfter = Object.getOwnPropertyDescriptor(win.MessageEvent.prototype, 'data');
  assert.strictEqual(descAfter.get, descBefore.get);
  const evt = new win.MessageEvent();
  evt.data = 'packet';
  assert.strictEqual(evt.data, 'packet');
});

test('findGameplayScene skips extra scenes inserted by other extensions', () => {
  const game = {
    scene: {
      scenes: [
        { key: 'boot' },
        { key: 'overlay-from-other-ext' },
        { key: 'world', stateManager: { selfPlayer: { energy: 12 } } },
      ],
    },
  };
  const scene = coexist.findGameplayScene(game);
  assert.strictEqual(scene.key, 'world');
});

test('getBypassFetch skips only the companion wrapper', () => {
  const { win, calls } = makeEnv();
  wrapFetch(win, 'other-fetch-before', calls);
  coexist.installNetworkHooks(win, {});
  const bypass = coexist.getBypassFetch(win);
  bypass('https://example.test/bypass');
  assert.ok(calls.some(c => c.kind === 'other-fetch-before'), 'bypass should still call the previous wrapper');
  assert.ok(calls.some(c => c.kind === 'native-fetch'));
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
