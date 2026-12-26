// storage-lookup.js — Storage dock placement + chest lookup helpers.
// Content-script + CommonJS so the companion UI and Node tests share logic.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HUD_TOP_SAFE = 72;
  const EDGE = 8;

  function itemQtyInChest(chest, itemId) {
    if (!chest || !itemId) return 0;
    const items = chest.items || [];
    let qty = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const id = it && (it.itemId || it.id);
      if (id && String(id) === String(itemId)) qty += Number(it.qty ?? it.quantity) || 0;
    }
    return qty;
  }

  /**
   * Find every cached chest that holds itemId.
   * Returns [{ mid, name, landId, qty, x, y, onCurrentMap }]
   */
  function findChestsWithItem(chests, itemId, currentMapId) {
    const out = [];
    const src = chests && typeof chests === 'object' ? chests : {};
    Object.keys(src).forEach((mid) => {
      const chest = src[mid] || {};
      const qty = itemQtyInChest(chest, itemId);
      if (qty <= 0) return;
      const landId = chest.landId != null ? String(chest.landId) : null;
      out.push({
        mid: String(mid),
        name: chest.storageName || chest.entityType || ('Chest ' + mid),
        landId,
        qty,
        x: typeof chest.x === 'number' ? chest.x : null,
        y: typeof chest.y === 'number' ? chest.y : null,
        onCurrentMap: !!(currentMapId && landId && String(currentMapId) === landId),
      });
    });
    out.sort((a, b) => b.qty - a.qty || String(a.name).localeCompare(String(b.name)));
    return out;
  }

  function readWorldPos(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const pairs = [
      [obj.x, obj.y],
      [obj.worldX, obj.worldY],
      [obj.position && obj.position.x, obj.position && obj.position.y],
      [obj.generic && obj.generic.x, obj.generic && obj.generic.y],
    ];
    for (let i = 0; i < pairs.length; i++) {
      const x = pairs[i][0];
      const y = pairs[i][1];
      if (typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y)) {
        return { x, y };
      }
    }
    return null;
  }

  /** Tile coords → pixels when values look like map tiles and the camera is in pixels. */
  function normalizeWorldPos(pos, cam) {
    if (!pos) return null;
    let x = pos.x;
    let y = pos.y;
    const looksLikeTiles = Math.abs(x) < 512 && Math.abs(y) < 512;
    const camLooksLikePixels = cam && cam.worldWidth > 800;
    if (looksLikeTiles && camLooksLikePixels) {
      x *= 32;
      y *= 32;
    }
    return { x, y };
  }

  function worldToScreenPoint(worldX, worldY, cam, canvasRect) {
    if (!cam || !canvasRect || !(cam.worldWidth > 0) || !(cam.worldHeight > 0)) return null;
    const relX = (worldX - cam.scrollX) / cam.worldWidth;
    const relY = (worldY - cam.scrollY) / cam.worldHeight;
    return {
      x: canvasRect.left + relX * canvasRect.width,
      y: canvasRect.top + relY * canvasRect.height,
      onScreen: relX >= -0.05 && relX <= 1.05 && relY >= -0.05 && relY <= 1.05,
    };
  }

  /**
   * Place the storage window beside the chat panel, or overlay it when there
   * is no room. Never centers it on the game viewport.
   *
   * panelRect / viewport use CSS pixels: {left, top, width, height} and
   * {width, height}. Returns {left, top, width, height, mode}.
   */
  function dockStorageRect(panelRect, viewport, opts) {
    const hud = (opts && opts.hudTopSafe) || HUD_TOP_SAFE;
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const width = Math.min(340, Math.max(260, Math.round(vw * 0.34)));
    const height = Math.min(420, Math.max(220, vh - hud - 24));

    const panel = panelRect && panelRect.width
      ? panelRect
      : { left: vw - 328, top: vh - 360, width: 312, height: 240 };

    const spaceLeft = panel.left - EDGE;
    const spaceRight = vw - (panel.left + panel.width) - EDGE;
    let mode = 'overlay';
    let left = panel.left;
    let top = panel.top;

    if (spaceLeft >= width + 6) {
      mode = 'beside-left';
      left = panel.left - width - 6;
    } else if (spaceRight >= width + 6) {
      mode = 'beside-right';
      left = panel.left + panel.width + 6;
    } else {
      mode = 'overlay';
      left = panel.left;
      top = panel.top;
    }

    left = Math.max(EDGE, Math.min(vw - width - EDGE, left));
    top = Math.max(hud, Math.min(vh - height - EDGE, top));
    return { left, top, width, height, mode };
  }

  return {
    HUD_TOP_SAFE,
    itemQtyInChest,
    findChestsWithItem,
    readWorldPos,
    normalizeWorldPos,
    worldToScreenPoint,
    dockStorageRect,
  };
});
