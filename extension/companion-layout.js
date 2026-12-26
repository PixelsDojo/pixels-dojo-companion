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
  // Original side-pin: Pixin sits well to the right of the camera-centered player.
  const SIDE_PIN_X = 480;
  const SIDE_PIN_Y = 320;
  const PANEL_WIDTH = 296;
  const PANEL_VW = 0.84;
  const VIEWPORT_INSET = 12;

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
      offsetX: SIDE_PIN_X,
      offsetY: SIDE_PIN_Y,
    };
  }

  /**
   * Pin the companion to the side of the screen, matching the pre-polish
   * placement: 480 px right and 320 px below the camera-centered player,
   * scaled by the live zoom factor. Never lands on the avatar.
   */
  function pinCompanionToSide(screen, zoomFactor, metrics, viewport) {
    const k = (typeof zoomFactor === 'number' && zoomFactor > 0) ? zoomFactor : 1;
    const visW = metrics && metrics.visW ? metrics.visW : 36;
    const visH = metrics && metrics.visH ? metrics.visH : 48;
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const margin = 16;
    const sx = screen && typeof screen.x === 'number' ? screen.x : vw / 2;
    const sy = screen && typeof screen.y === 'number' ? screen.y : vh * 0.45;
    const cx = Math.max(visW / 2 + margin, Math.min(vw - visW / 2 - margin, sx + SIDE_PIN_X * k));
    const bottom = Math.max(visH + margin, Math.min(vh - margin, sy + SIDE_PIN_Y * k));
    return { cx, bottom, visW, visH, sidePinned: cx > vw * 0.62 };
  }

  function slimPanelWidth(viewportWidth) {
    const vw = viewportWidth || 1280;
    return Math.min(PANEL_WIDTH, Math.max(180, vw - VIEWPORT_INSET * 2), Math.round(vw * PANEL_VW));
  }

  function tuckPanelToSide(panelWidth, viewportWidth) {
    const vw = viewportWidth || 1280;
    const width = panelWidth || slimPanelWidth(vw);
    return Math.max(VIEWPORT_INSET, vw - width - VIEWPORT_INSET);
  }

  /** Keep the whole panel, including input + Send, inside the viewport. */
  function clampPanelToViewport(left, width, viewportWidth) {
    const vw = viewportWidth || 1280;
    const w = Math.min(width || PANEL_WIDTH, Math.max(180, vw - VIEWPORT_INSET * 2));
    let x = typeof left === 'number' ? left : tuckPanelToSide(w, vw);
    if (x + w > vw - VIEWPORT_INSET) x = vw - VIEWPORT_INSET - w;
    if (x < VIEWPORT_INSET) x = VIEWPORT_INSET;
    return { left: x, width: w, right: x + w, fits: x >= VIEWPORT_INSET && x + w <= vw - VIEWPORT_INSET };
  }

  function toriiOverlapsPanel(toggleRect, panelRect) {
    if (!toggleRect || !panelRect) return false;
    return !(toggleRect.left >= panelRect.right || toggleRect.right <= panelRect.left
      || toggleRect.top >= panelRect.bottom || toggleRect.bottom <= panelRect.top);
  }

  /**
   * Hover/click menu state machine.
   * state: { open, pinned }
   * event: hover-enter | hover-leave | click-toggle | outside | escape | item
   */
  function nextMenuState(state, event) {
    const cur = { open: !!(state && state.open), pinned: !!(state && state.pinned) };
    if (event === 'hover-enter') return { open: true, pinned: cur.pinned };
    if (event === 'hover-leave') return cur.pinned ? cur : { open: false, pinned: false };
    if (event === 'click-toggle') {
      if (cur.open && cur.pinned) return { open: false, pinned: false };
      return { open: true, pinned: true };
    }
    if (event === 'outside' || event === 'escape' || event === 'item') {
      return { open: false, pinned: false };
    }
    return cur;
  }

  function menuPopoutBox(panelRect, viewport) {
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const panel = panelRect && panelRect.width
      ? panelRect
      : { left: tuckPanelToSide(PANEL_WIDTH, vw), top: 80, width: PANEL_WIDTH, height: 280 };
    const width = Math.min(panel.width, 280);
    let left = panel.left + panel.width - width;
    left = Math.max(8, Math.min(vw - width - 8, left));
    return { left, top: panel.top + 36, width, rightAligned: true };
  }

  return {
    AVATAR_WORLD_H,
    LAYOUT_H,
    MIN_VIS_H,
    MAX_VIS_H,
    SIDE_PIN_X,
    SIDE_PIN_Y,
    PANEL_WIDTH,
    VIEWPORT_INSET,
    cssPerWorldUnit,
    companionSpriteMetrics,
    pinCompanionToSide,
    slimPanelWidth,
    tuckPanelToSide,
    clampPanelToViewport,
    toriiOverlapsPanel,
    nextMenuState,
    menuPopoutBox,
  };
});
