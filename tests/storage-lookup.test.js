#!/usr/bin/env node
/**
 * Storage docking + chest lookup / highlight helpers.
 *
 * Run: node tests/storage-lookup.test.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const storage = require(path.join(__dirname, '..', 'extension', 'storage-lookup.js'));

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

test('laptop viewports overlay storage on the chat panel footprint', () => {
  const panel = { left: 900, top: 220, width: 380, height: 280 };
  const dock = storage.dockStorageRect(panel, { width: 1366, height: 768 }, { hudTopSafe: 72 });
  assert.strictEqual(dock.mode, 'overlay');
  assert.strictEqual(dock.left, panel.left);
  assert.strictEqual(dock.width, panel.width);
  assert.ok(dock.top >= 72, 'storage should stay below the HUD safe area');
  assert.ok(dock.left > 1366 * 0.5, 'storage should stay on the chat side, not the center avatar');
});

test('wide desktops may dock storage to the right margin only', () => {
  const panel = { left: 1080, top: 240, width: 380, height: 280 };
  const dock = storage.dockStorageRect(panel, { width: 1920, height: 1080 }, { hudTopSafe: 72 });
  assert.strictEqual(dock.mode, 'beside-right');
  assert.ok(dock.left >= panel.left + panel.width, 'wide dock should sit to the right of chat');
  assert.ok(dock.left >= 1920 * 0.58, 'wide dock should stay in the right margin');
});

test('overlays the chat panel when a wide right dock would leave the viewport', () => {
  const dock = storage.dockStorageRect(
    { left: 1500, top: 180, width: 380, height: 280 },
    { width: 1600, height: 900 },
    { hudTopSafe: 72 }
  );
  assert.strictEqual(dock.mode, 'overlay');
  assert.ok(dock.left >= 8);
  assert.ok(dock.top >= 72);
});

test('findChestsWithItem lists every chest, land, and quantity', () => {
  const chests = {
    a1: { storageName: 'Seed chest', landId: 'shareRent', items: [{ itemId: 'itm_popberry', qty: 7 }] },
    b2: { storageName: 'Barn', landId: 'pixelsNFTFarm-12', items: [{ itemId: 'itm_popberry', qty: 3 }, { itemId: 'itm_wood', qty: 9 }] },
    c3: { storageName: 'Empty', landId: 'shareRent', items: [{ itemId: 'itm_wood', qty: 1 }] },
  };
  const hits = storage.findChestsWithItem(chests, 'itm_popberry', 'shareRent');
  assert.strictEqual(hits.length, 2);
  assert.strictEqual(hits[0].name, 'Seed chest');
  assert.strictEqual(hits[0].qty, 7);
  assert.strictEqual(hits[0].onCurrentMap, true);
  assert.strictEqual(hits[1].landId, 'pixelsNFTFarm-12');
  assert.strictEqual(hits[1].onCurrentMap, false);
});

test('worldToScreenPoint maps chest world coords through cameraFrame', () => {
  const screen = storage.worldToScreenPoint(
    160, 96,
    { scrollX: 100, scrollY: 50, worldWidth: 200, worldHeight: 100 },
    { left: 10, top: 20, width: 400, height: 200 }
  );
  assert.strictEqual(screen.x, 10 + ((160 - 100) / 200) * 400);
  assert.strictEqual(screen.y, 20 + ((96 - 50) / 100) * 200);
  assert.strictEqual(screen.onScreen, true);
});

test('normalizeWorldPos converts tile coords when the camera is in pixels', () => {
  const pos = storage.normalizeWorldPos({ x: 10, y: 4 }, { worldWidth: 1920, worldHeight: 1080 });
  assert.deepStrictEqual(pos, { x: 320, y: 128 });
});

test('readWorldPos accepts Phaser x/y and Colyseus position objects', () => {
  assert.deepStrictEqual(storage.readWorldPos({ x: 12, y: 34 }), { x: 12, y: 34 });
  assert.deepStrictEqual(storage.readWorldPos({ position: { x: 5, y: 6 } }), { x: 5, y: 6 });
  assert.strictEqual(storage.readWorldPos({}), null);
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
