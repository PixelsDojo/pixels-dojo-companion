// companion-layout.js — zoom-matched sprite sizing for the floating companion.
// Content-script + CommonJS so the UI and Node tests share the same math.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Pixels Online avatars are about 48 world units tall (32×48 sprite).
  const AVATAR_WORLD_H = 48;
  const LAYOUT_H = 64;          // #px-float-sprite CSS height before scale
  const MIN_VIS_H = 36;         // stays clickable when zoomed far out
  const MAX_VIS_H = 96;         // never balloons past ~2× avatar
  const SIDE_GAP_WORLD = 40;    // stand beside the player, in world units
  const FOOT_GAP_WORLD = 8;

  function cssPerWorldUnit(cam, canvasRect) {
    if (canvasRect && canvasRect.width > 0 && cam && cam.worldWidth > 0) {
      return canvasRect.width / cam.worldWidth;
    }
    const zoom = cam && typeof cam.zoom === 'number' && cam.zoom > 0 ? cam.zoom : 1;
    const displayScale = (canvasRect && canvasRect.width > 0 && typeof window !== 'undefined' && window.innerWidth)
      ? canvasRect.width / Math.max(1, window.innerWidth)
      : 1;
    return zoom * displayScale;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  /**
   * Size the 48×64 layout sprite so its on-screen height matches a Pixels avatar.
   * Returns { cssPerWorld, visW, visH, scale, offsetX, offsetY }.
   */
  function companionSpriteMetrics(cam, canvasRect) {
    const cssPerWorld = cssPerWorldUnit(cam, canvasRect);
    const rawH = AVATAR_WORLD_H * cssPerWorld;
    const visH = clamp(rawH, MIN_VIS_H, MAX_VIS_H);
    const scale = visH / LAYOUT_H;
    const visW = 48 * scale;
    return {
      cssPerWorld,
      visW,
      visH,
      scale,
      offsetX: SIDE_GAP_WORLD * cssPerWorld,
      offsetY: FOOT_GAP_WORLD * cssPerWorld,
    };
  }

  return {
    AVATAR_WORLD_H,
    LAYOUT_H,
    MIN_VIS_H,
    MAX_VIS_H,
    cssPerWorldUnit,
    companionSpriteMetrics,
  };
});
