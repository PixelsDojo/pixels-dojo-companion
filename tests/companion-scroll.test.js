#!/usr/bin/env node
/**
 * Capture-phase companion wheel scrolling.
 *
 * Run: node tests/companion-scroll.test.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const scroll = require(path.join(__dirname, '..', 'extension', 'companion-scroll.js'));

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

function makeStorageTree() {
  const content = {
    id: 'px-storage-content',
    scrollTop: 0,
    scrollHeight: 640,
    clientHeight: 180,
    parentElement: null,
    contains(node) { return node === this || node === item; },
  };
  const item = {
    id: '',
    parentElement: content,
    closest(sel) {
      if (sel === '#px-storage-content') return content;
      if (sel === '#px-storage-modal-box') return box;
      return null;
    },
  };
  const box = {
    id: 'px-storage-modal-box',
    scrollTop: 0,
    scrollHeight: 220,
    clientHeight: 220,
    parentElement: null,
    querySelector(sel) {
      if (sel === '#px-storage-content') return content;
      if (sel === '#px-storage-lookup') return null;
      return null;
    },
    contains(node) { return node === this || node === content || node === item; },
  };
  content.parentElement = box;
  content.closest = function (sel) {
    if (sel === '#px-storage-content') return content;
    if (sel === '#px-storage-modal-box') return box;
    return null;
  };
  return { box, content, item };
}

test('line and page wheel deltas normalize to pixels', () => {
  assert.strictEqual(scroll.normalizeWheelDelta({ deltaY: 3, deltaMode: 1 }, { clientHeight: 200 }), 48);
  assert.strictEqual(scroll.normalizeWheelDelta({ deltaY: 1, deltaMode: 2 }, { clientHeight: 180 }), 180);
  assert.strictEqual(scroll.normalizeWheelDelta({ deltaY: 40, deltaMode: 0 }, { clientHeight: 180 }), 40);
});

test('capture-phase wheel over Storage scrolls scrollTop and blocks the game listener', () => {
  const tree = makeStorageTree();
  const order = [];
  let gameSawWheel = false;
  let stopped = false;
  let immediate = false;
  let prevented = false;

  const event = {
    target: tree.item,
    deltaY: 48,
    deltaMode: 0,
    cancelable: true,
    stopPropagation() { stopped = true; order.push('stop'); },
    stopImmediatePropagation() { immediate = true; stopped = true; order.push('immediate'); },
    preventDefault() { prevented = true; order.push('prevent'); },
  };

  // Companion capture listener runs first because it is installed at document_start.
  const handled = scroll.handleCompanionWheel(event);
  order.push('companion');

  // A later window/document game listener must not run after stopImmediatePropagation.
  if (!immediate) {
    gameSawWheel = true;
    order.push('game');
  }

  assert.strictEqual(handled, true);
  assert.strictEqual(tree.content.scrollTop, 48);
  assert.ok(stopped, 'wheel must stop propagation');
  assert.ok(immediate, 'wheel must stop immediate propagation');
  assert.ok(prevented, 'wheel must preventDefault so the game cannot own the gesture');
  assert.strictEqual(gameSawWheel, false, 'game window wheel listener must not run');
  assert.deepStrictEqual(order.slice(0, 3), ['immediate', 'stop', 'prevent']);
});

test('wheel outside companion UI is left for the game', () => {
  const canvas = {
    closest() { return null; },
  };
  let stopped = false;
  const handled = scroll.handleCompanionWheel({
    target: canvas,
    deltaY: 20,
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; },
    preventDefault() {},
  });
  assert.strictEqual(handled, false);
  assert.strictEqual(stopped, false);
});

test('wheel guard installs as a capture, non-passive window listener', () => {
  const calls = [];
  const win = {
    addEventListener(type, fn, opts) { calls.push({ type, fn, opts }); },
  };
  assert.strictEqual(scroll.installCompanionWheelGuard(win), true);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].type, 'wheel');
  assert.strictEqual(calls[0].opts.capture, true);
  assert.strictEqual(calls[0].opts.passive, false);
  assert.strictEqual(scroll.installCompanionWheelGuard(win), true);
  assert.strictEqual(calls.length, 1, 'guard should install only once');
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
