#!/usr/bin/env node
/**
 * Zoom-matched companion sprite sizing.
 *
 * Run: node tests/companion-layout.test.js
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

test('at zoom 1 the companion matches a 48-world-unit avatar', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1280, worldHeight: 720, zoom: 1 },
    { width: 1280, height: 720 }
  );
  assert.strictEqual(metrics.cssPerWorld, 1);
  assert.strictEqual(metrics.visH, 48);
  assert.ok(Math.abs(metrics.scale - (48 / 64)) < 0.0001);
});

test('zooming out shrinks the companion and zooming in grows it', () => {
  const out = layout.companionSpriteMetrics(
    { worldWidth: 2560, worldHeight: 1440, zoom: 0.5 },
    { width: 1280, height: 720 }
  );
  const inn = layout.companionSpriteMetrics(
    { worldWidth: 640, worldHeight: 360, zoom: 2 },
    { width: 1280, height: 720 }
  );
  assert.ok(out.visH < 48, 'zoomed-out companion should be shorter than the default avatar');
  assert.ok(inn.visH > 48, 'zoomed-in companion should be taller than the default avatar');
});

test('sprite height stays inside the min/max clamps', () => {
  const tiny = layout.companionSpriteMetrics(
    { worldWidth: 12800, worldHeight: 7200, zoom: 0.1 },
    { width: 1280, height: 720 }
  );
  const huge = layout.companionSpriteMetrics(
    { worldWidth: 320, worldHeight: 180, zoom: 4 },
    { width: 1280, height: 720 }
  );
  assert.strictEqual(tiny.visH, layout.MIN_VIS_H);
  assert.strictEqual(huge.visH, layout.MAX_VIS_H);
});

test('companion stays side-pinned away from the center avatar', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1366, worldHeight: 768, zoom: 1 },
    { width: 1366, height: 768 }
  );
  const pinned = layout.pinCompanionToSide(
    { x: 683, y: 346 },
    1,
    metrics,
    { width: 1366, height: 768 }
  );
  assert.ok(pinned.cx > 1366 * 0.62, 'Pixin should stay on the side of the screen');
  assert.ok(Math.abs(pinned.cx - 683) > 200, 'Pixin should not sit on top of the player avatar');
  assert.strictEqual(pinned.cx, 683 + 480);
  assert.strictEqual(metrics.visH, 48);
});

test('slim panel tucks to the right edge at 296px', () => {
  assert.strictEqual(layout.slimPanelWidth(1366), 296);
  assert.strictEqual(layout.tuckPanelToSide(296, 1366), 1366 - 296 - 12);
  assert.ok(layout.tuckPanelToSide(296, 1366) > 1366 * 0.7);
});

test('panel and input stay inside the viewport with a 12px inset', () => {
  const width = layout.slimPanelWidth(1366);
  const left = layout.tuckPanelToSide(width, 1366);
  const box = layout.clampPanelToViewport(left, width, 1366);
  assert.ok(box.fits);
  assert.ok(box.right <= 1366 - 12);
  assert.ok(box.left >= 12);
  const overflow = layout.clampPanelToViewport(1200, 296, 1366);
  assert.ok(overflow.right <= 1366 - 12);
});

test('open chat hides the Torii launcher so it cannot cover the input', () => {
  const panel = { left: 1058, top: 400, right: 1354, bottom: 700 };
  const torii = { left: 1300, top: 640, right: 1350, bottom: 690 };
  assert.strictEqual(layout.toriiOverlapsPanel(torii, panel), true);
});

test('canvas CSS size is part of the world-to-screen ratio', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1280, worldHeight: 720, zoom: 1 },
    { width: 640, height: 360 }
  );
  assert.strictEqual(metrics.cssPerWorld, 0.5);
  assert.strictEqual(metrics.visH, layout.MIN_VIS_H);
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
