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
