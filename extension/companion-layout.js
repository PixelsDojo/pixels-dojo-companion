// companion-layout.js — zoom-matched sprite sizing for the floating companion.
// Content-script + CommonJS so the UI and Node tests share the same math.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Pixels Online avatars are about 48 world units tall (32×48 sprite).
  // Live playerDisplayHeight wins when the Phaser sprite reports one.
  const AVATAR_WORLD_H = 48;
  const LAYOUT_H = 64;          // #px-float-sprite CSS height before scale
  const MIN_VIS_H = 36;         // stays clickable when zoomed far out
  const MAX_VIS_H = 96;         // never balloons past ~2× avatar
  // Side-pin: Pixin stays well right of the camera-centered player, and
  // gently below-right so he stands on the playable grass instead of the cliff.
  const SIDE_PIN_X = 480;
  const SIDE_PIN_Y = 100;
  // Sprite centre sits this far in from the speech bubble's left edge.
  const SPRITE_PANEL_INSET = 24;
  const PLAYER_CLEAR_PX = 120;
  const BOTTOM_CLEARANCE_PX = 120;
  const BOTTOM_CLEARANCE_FRAC = 0.18;
  const PANEL_WIDTH = 296;
  const PANEL_VW = 0.84;
  const VIEWPORT_INSET = 12;
  const HUD_TOP_SAFE = 72;

  function positive(n) {
    return typeof n === 'number' && isFinite(n) && n > 0;
  }

  function cameraZoom(cam, smoothedZoom) {
    if (positive(smoothedZoom)) return smoothedZoom;
    if (cam && positive(cam.zoom)) return cam.zoom;
    return 1;
  }

  /**
   * CSS pixels per Phaser game pixel.
   * Pixels sets the canvas to window.innerWidth × innerHeight, so this is ~1
   * when camera.width matches the canvas CSS box. Browser zoom changes CSS
   * pixels and the canvas together; dividing by camera size keeps the ratio
   * from drifting the way canvasRect / worldView.width does when worldView
   * is stale or still in the previous game-pixel size.
   */
  function cssPerGamePixel(cam, canvasRect) {
    const rectW = canvasRect && positive(canvasRect.width) ? canvasRect.width : 0;
    const rectH = canvasRect && positive(canvasRect.height) ? canvasRect.height : 0;
    const camW = cam && positive(cam.cameraWidth) ? cam.cameraWidth : 0;
    const camH = cam && positive(cam.cameraHeight) ? cam.cameraHeight : 0;
    if (rectH && camH) return rectH / camH;
    if (rectW && camW) return rectW / camW;
    return 1;
  }

  /**
   * World-unit → CSS-pixel scale.
   * Prefer camera zoom × (canvas CSS / camera game size). That equals
   * AVATAR_WORLD_H * zoom when 1 game pixel = 1 CSS pixel, and it does not
   * invert when browser zoom grows canvasRect while worldView lags.
   * Fall back to canvasRect / worldView only when camera size is missing,
   * and ignore that ratio when it disagrees with a known camera zoom.
   */
  function cssPerWorldUnit(cam, canvasRect, smoothedZoom) {
    const zoom = cameraZoom(cam, smoothedZoom);
    const hasCameraSize = cam && (positive(cam.cameraWidth) || positive(cam.cameraHeight));
    if (hasCameraSize) return zoom * cssPerGamePixel(cam, canvasRect);

    if (canvasRect && positive(canvasRect.width) && cam && positive(cam.worldWidth)) {
      const implied = canvasRect.width / cam.worldWidth;
      // worldView.width = camera.width / zoom. If the canvas CSS box moved
      // with browser zoom but worldView did not, implied drifts away from zoom.
      if (cam && positive(cam.zoom) && Math.abs(implied - cam.zoom) / cam.zoom > 0.12) {
        return zoom;
      }
      return implied;
    }
    return zoom;
  }

  function avatarWorldHeight(cam) {
    const live = cam && cam.playerDisplayHeight;
    if (positive(live) && live >= 16 && live <= 160) return live;
    return AVATAR_WORLD_H;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function bottomClearance(viewportHeight) {
    const vh = positive(viewportHeight) ? viewportHeight : 720;
    return Math.max(BOTTOM_CLEARANCE_PX, Math.round(vh * BOTTOM_CLEARANCE_FRAC));
  }

  /**
   * Size the 48×64 layout sprite so its on-screen height matches a Pixels avatar.
   * smoothedZoom eases in-game zoom so the sprite glides instead of jumping.
   * Returns { cssPerWorld, visW, visH, scale, offsetX, offsetY }.
   */
  function companionSpriteMetrics(cam, canvasRect, smoothedZoom) {
    const cssPerWorld = cssPerWorldUnit(cam, canvasRect, smoothedZoom);
    const rawH = avatarWorldHeight(cam) * cssPerWorld;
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
   * Horizontal centre for the companion: lined up with the left edge of the
   * right-tucked speech bubble, and kept clear of the center player avatar.
   */
  function spriteCenterBesidePanel(panelLeft, visW, viewport, playerX) {
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const width = visW || 36;
    const margin = 16;
    const left = typeof panelLeft === 'number' ? panelLeft : tuckPanelToSide(slimPanelWidth(vw), vw);
    const desired = left + SPRITE_PANEL_INSET;
    const sx = typeof playerX === 'number' ? playerX : vw / 2;
    const clearOfPlayer = sx + PLAYER_CLEAR_PX;
    const cx = Math.max(width / 2 + margin, Math.min(vw - width / 2 - margin, Math.max(desired, clearOfPlayer)));
    return cx;
  }

  /**
   * Pin the companion beside the right-tucked speech bubble, about 100 px
   * below the camera-centered player. His centre lines up with the bubble's
   * left edge so he stands slightly closer to the player, while the bubble
   * and menu stay on the right. Feet stay at least 120 px (or 18% of the
   * viewport) above the bottom so he stands on the map grass.
   */
  function pinCompanionToSide(screen, zoomFactor, metrics, viewport) {
    const k = positive(zoomFactor) ? zoomFactor : 1;
    const visW = metrics && metrics.visW ? metrics.visW : 36;
    const visH = metrics && metrics.visH ? metrics.visH : 48;
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const margin = 16;
    const sx = screen && typeof screen.x === 'number' ? screen.x : vw / 2;
    const sy = screen && typeof screen.y === 'number' ? screen.y : vh * 0.45;
    const panelLeft = tuckPanelToSide(slimPanelWidth(vw), vw);
    const cx = spriteCenterBesidePanel(panelLeft, visW, { width: vw, height: vh }, sx);
    const clearance = bottomClearance(vh);
    const maxBottom = Math.max(visH + margin, vh - clearance);
    const desired = sy + SIDE_PIN_Y * k;
    const bottom = Math.max(visH + margin, Math.min(maxBottom, desired));
    return {
      cx,
      bottom,
      visW,
      visH,
      clearance,
      panelLeft,
      sidePinned: cx > vw * 0.62,
      alignedToPanelLeft: Math.abs(cx - (panelLeft + SPRITE_PANEL_INSET)) <= 2 || cx >= sx + PLAYER_CLEAR_PX,
      aboveCliff: bottom <= vh - Math.min(clearance, vh - visH - margin),
    };
  }

  /** Torii arch and the companion sprite are mutually exclusive. */
  function toriiShouldHide(spriteShown) {
    return !!spriteShown;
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

  /**
   * Speech-bubble box sitting above the raised sprite, below the top HUD,
   * and fully inside the viewport.
   */
  function panelBoxAboveSprite(pinned, viewport, panelHeight) {
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const width = slimPanelWidth(vw);
    const tucked = tuckPanelToSide(width, vw);
    const clamped = clampPanelToViewport(tucked, width, vw);
    const headY = pinned && typeof pinned.bottom === 'number'
      ? pinned.bottom - (pinned.visH || 48)
      : vh * 0.45;
    const height = Math.max(180, Math.min(panelHeight || 280, vh - HUD_TOP_SAFE - 24));
    let bottom = headY - 8;
    let top = bottom - height;
    if (top < HUD_TOP_SAFE) {
      top = HUD_TOP_SAFE;
      bottom = Math.min(vh - VIEWPORT_INSET, top + height);
    }
    if (bottom > vh - VIEWPORT_INSET) {
      bottom = vh - VIEWPORT_INSET;
      top = Math.max(HUD_TOP_SAFE, bottom - height);
    }
    return {
      left: clamped.left,
      right: clamped.right,
      width: clamped.width,
      top,
      bottom,
      height: bottom - top,
      fits: clamped.fits && top >= HUD_TOP_SAFE && bottom <= vh - VIEWPORT_INSET,
      belowHud: top >= HUD_TOP_SAFE,
    };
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
    SPRITE_PANEL_INSET,
    PLAYER_CLEAR_PX,
    BOTTOM_CLEARANCE_PX,
    BOTTOM_CLEARANCE_FRAC,
    PANEL_WIDTH,
    VIEWPORT_INSET,
    HUD_TOP_SAFE,
    cssPerGamePixel,
    cssPerWorldUnit,
    companionSpriteMetrics,
    pinCompanionToSide,
    spriteCenterBesidePanel,
    toriiShouldHide,
    bottomClearance,
    slimPanelWidth,
    tuckPanelToSide,
    clampPanelToViewport,
    panelBoxAboveSprite,
    toriiOverlapsPanel,
    nextMenuState,
    menuPopoutBox,
  };
});
