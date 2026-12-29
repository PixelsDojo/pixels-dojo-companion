#!/usr/bin/env node
/**
 * Companion Menu hover/click pop-out state.
 *
 * Run: node tests/menu-popout.test.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const layout = require(path.join(__dirname, '..', 'extension', 'companion-layout.js'));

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

test('hover opens the menu and hover-leave closes it when not pinned', () => {
  let state = { open: false, pinned: false };
  state = layout.nextMenuState(state, 'hover-enter');
  assert.deepStrictEqual(state, { open: true, pinned: false });
  state = layout.nextMenuState(state, 'hover-leave');
  assert.deepStrictEqual(state, { open: false, pinned: false });
});

test('click pins the menu open until outside, escape, or an item click', () => {
  let state = layout.nextMenuState({ open: false, pinned: false }, 'click-toggle');
  assert.deepStrictEqual(state, { open: true, pinned: true });
  state = layout.nextMenuState(state, 'hover-leave');
  assert.deepStrictEqual(state, { open: true, pinned: true });
  assert.deepStrictEqual(layout.nextMenuState(state, 'outside'), { open: false, pinned: false });
  assert.deepStrictEqual(layout.nextMenuState(state, 'escape'), { open: false, pinned: false });
  assert.deepStrictEqual(layout.nextMenuState(state, 'item'), { open: false, pinned: false });
});

test('second click on a pinned menu closes it', () => {
  const open = layout.nextMenuState({ open: false, pinned: false }, 'click-toggle');
  assert.deepStrictEqual(layout.nextMenuState(open, 'click-toggle'), { open: false, pinned: false });
});

test('pop-out stays right-aligned to the slim side panel', () => {
  const panel = { left: 1062, top: 220, width: 296, height: 280 };
  const box = layout.menuPopoutBox(panel, { width: 1366, height: 768 });
  assert.strictEqual(box.rightAligned, true);
  assert.ok(box.left + box.width <= panel.left + panel.width + 0.1);
  assert.ok(box.left >= panel.left - 0.1);
  assert.ok(box.left > 1366 * 0.6, 'menu should stay on the side, not the center avatar');
  assert.ok(box.left + box.width <= 1366 - 8);
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
