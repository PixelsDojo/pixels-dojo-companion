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
  const panelLeft = layout.tuckPanelToSide(layout.slimPanelWidth(1366), 1366);
  assert.strictEqual(pinned.cx, panelLeft + layout.SPRITE_PANEL_INSET);
  assert.ok(pinned.cx < 683 + 480, 'Pixin should stand closer to the player than the old 480px pin');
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

test('Torii arch and Pixin are mutually exclusive', () => {
  assert.strictEqual(layout.toriiShouldHide(false), false, 'Torii shows only when Pixin is dismissed');
  assert.strictEqual(layout.toriiShouldHide(true), true, 'Torii hides whenever Pixin is on screen');
});

test('canvas CSS size is part of the world-to-screen ratio', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1280, worldHeight: 720, zoom: 1, cameraWidth: 1280, cameraHeight: 720 },
    { width: 640, height: 360 }
  );
  assert.strictEqual(metrics.cssPerWorld, 0.5);
  assert.strictEqual(metrics.visH, layout.MIN_VIS_H);
});

function browserZoomFrame(browserZoom, gameZoom, staleWorld) {
  // Laptop CSS viewport grows as browser zoom drops: 100% → 1366, 80% → 1707.5.
  const cssW = 1366 / browserZoom;
  const cssH = 768 / browserZoom;
  const worldW = staleWorld ? (1366 / gameZoom) : (cssW / gameZoom);
  const worldH = staleWorld ? (768 / gameZoom) : (cssH / gameZoom);
  return {
    cam: {
      worldWidth: worldW,
      worldHeight: worldH,
      zoom: gameZoom,
      cameraWidth: cssW,
      cameraHeight: cssH,
      playerDisplayHeight: 56,
    },
    rect: { width: cssW, height: cssH },
  };
}

test('browser zoom 80% vs 100% vs 125% does not invert Pixin CSS height', () => {
  const heights = [0.8, 1, 1.25].map((browserZoom) => {
    const frame = browserZoomFrame(browserZoom, 1, false);
    return layout.companionSpriteMetrics(frame.cam, frame.rect).visH;
  });
  assert.ok(heights[1] >= heights[0], '100% zoom must not be shorter than 80% zoom');
  assert.ok(Math.abs(heights[0] - heights[1]) < 0.001);
  assert.ok(Math.abs(heights[1] - heights[2]) < 0.001);
  assert.strictEqual(heights[1], 56);
});

test('stale worldView after browser zoom does not make 100% smaller than 80%', () => {
  // Old bug: canvas CSS width grows at 80% while worldView stays at the 100% size,
  // so canvasRect.width / worldWidth inflates and Pixin gets taller at 80%.
  const at80 = browserZoomFrame(0.8, 1, true);
  const at100 = browserZoomFrame(1, 1, true);
  const at125 = browserZoomFrame(1.25, 1, true);
  const h80 = layout.companionSpriteMetrics(at80.cam, at80.rect).visH;
  const h100 = layout.companionSpriteMetrics(at100.cam, at100.rect).visH;
  const h125 = layout.companionSpriteMetrics(at125.cam, at125.rect).visH;
  assert.ok(h100 >= h80, 'Pixin at 100% must not be smaller than at 80%');
  assert.ok(Math.abs(h80 - h100) < 0.001);
  assert.ok(Math.abs(h100 - h125) < 0.001);

  // Prove the old ratio really inverted, so this test would fail on canvas/worldWidth.
  const old80 = at80.rect.width / at80.cam.worldWidth;
  const old100 = at100.rect.width / at100.cam.worldWidth;
  assert.ok(old80 > old100, 'stale worldView makes the old CSS ratio larger at 80%');
});

test('smoothed zoom is used for sprite scale', () => {
  const cam = { worldWidth: 683, worldHeight: 384, zoom: 2, cameraWidth: 1366, cameraHeight: 768, playerDisplayHeight: 48 };
  const rect = { width: 1366, height: 768 };
  const snapped = layout.companionSpriteMetrics(cam, rect, 2);
  const easing = layout.companionSpriteMetrics(cam, rect, 1.5);
  assert.strictEqual(snapped.visH, 96);
  assert.ok(easing.visH < snapped.visH);
  assert.ok(Math.abs(easing.cssPerWorld - 1.5) < 0.0001);
});

test('laptop 100% zoom matches a 55-65px player avatar', () => {
  const metrics = layout.companionSpriteMetrics(
    {
      worldWidth: 1366,
      worldHeight: 768,
      zoom: 1,
      cameraWidth: 1366,
      cameraHeight: 768,
      playerDisplayHeight: 60,
    },
    { width: 1366, height: 768 }
  );
  assert.ok(metrics.visH >= 55 && metrics.visH <= 65);
  assert.strictEqual(metrics.visH, 60);
});

test('raised side pin stays on the grass, above the cliff, and clear of the avatar', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1366, worldHeight: 768, zoom: 1, cameraWidth: 1366, cameraHeight: 768, playerDisplayHeight: 60 },
    { width: 1366, height: 768 }
  );
  const vw = 1366;
  const vh = 768;
  const pinned = layout.pinCompanionToSide({ x: 683, y: 346 }, 1, metrics, { width: vw, height: vh });
  const clearance = layout.bottomClearance(vh);
  assert.ok(layout.SIDE_PIN_Y >= 80 && layout.SIDE_PIN_Y <= 120);
  assert.ok(pinned.cx > vw * 0.62, 'Pixin should stay on the right side');
  assert.ok(Math.abs(pinned.cx - 683) > 200, 'Pixin should not sit on the center avatar');
  assert.strictEqual(pinned.cx, pinned.panelLeft + layout.SPRITE_PANEL_INSET);
  assert.ok(pinned.alignedToPanelLeft);
  assert.ok(pinned.bottom <= vh - 100, 'feet should stay well above the bottom cliff');
  assert.ok(pinned.bottom <= vh - clearance);
  assert.ok(pinned.bottom < vh - 16, 'old vh-16 cliff pin must not come back');
  assert.ok(pinned.aboveCliff);
});

test('chat panel stays inside the viewport and below the HUD with the raised sprite', () => {
  const metrics = layout.companionSpriteMetrics(
    { worldWidth: 1366, worldHeight: 768, zoom: 1, cameraWidth: 1366, cameraHeight: 768, playerDisplayHeight: 60 },
    { width: 1366, height: 768 }
  );
  const pinned = layout.pinCompanionToSide(
    { x: 683, y: 346 },
    1,
    metrics,
    { width: 1366, height: 768 }
  );
  const panel = layout.panelBoxAboveSprite(pinned, { width: 1366, height: 768 }, 280);
  assert.ok(panel.fits);
  assert.ok(panel.belowHud);
  assert.ok(panel.left >= 12);
  assert.ok(panel.right <= 1366 - 12);
  assert.ok(panel.top >= layout.HUD_TOP_SAFE);
  assert.ok(panel.bottom <= pinned.bottom - metrics.visH);
  assert.ok(pinned.cx >= panel.left && pinned.cx <= panel.left + 32, 'sprite centre should sit on the bubble left edge');
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
