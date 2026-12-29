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
  const WIDE_DOCK_MIN_WIDTH = 1500;
  const CENTER_SAFE_RATIO = 0.58;

  function normalizeItemId(itemId) {
    return String(itemId || '').trim().toLowerCase();
  }

  function sameItemId(a, b) {
    const left = normalizeItemId(a);
    return !!left && left === normalizeItemId(b);
  }

  /**
   * Compare land ids without depending on case. Farm aliases that the game
   * already treats as the same land (pixelsNFTFarm-12, farmLand12, nftFarm12)
   * share one key. Interior and exterior ids stay distinct.
   */
  function canonicalMapId(mapId) {
    const raw = String(mapId || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    const house = lower.match(/^nfthouse[_-]?(\d+)$/);
    if (house) return 'house:' + house[1];
    if (/^\d+$/.test(lower)) return 'land:' + lower;
    const farm = lower.match(/^(?:pixelsnftfarm|farmland|nftfarm|nftland)[_-]?(\d+)$/);
    if (farm) return 'land:' + farm[1];
    return lower;
  }

  function sameMapId(a, b) {
    const left = canonicalMapId(a);
    const right = canonicalMapId(b);
    return !!left && left === right;
  }

  function chestItemId(entry) {
    if (entry == null) return '';
    if (typeof entry === 'string' || typeof entry === 'number') return String(entry);
    if (typeof entry !== 'object') return '';
    const nested = entry.item;
    const raw = entry.itemId
      || (nested && typeof nested === 'object' ? (nested.id || nested.itemId) : null)
      || (typeof nested === 'string' || typeof nested === 'number' ? nested : null)
      || entry.id
      || '';
    const id = String(raw || '');
    return id === '[object Object]' ? '' : id;
  }

  function chestItemQty(entry) {
    if (entry == null || typeof entry !== 'object') return 0;
    const qty = Number(entry.qty ?? entry.quantity);
    return isFinite(qty) ? qty : 0;
  }

  /**
   * Live Pixels chest slots are { item: { id }, quantity }.
   * Cached companion chests are { itemId, qty }. Accept both, plus slot maps.
   */
  function listChestItems(chest) {
    const raw = chest && chest.items;
    const out = [];
    const push = (entry, key) => {
      if (entry == null) return;
      if (typeof entry === 'number') {
        if (key) out.push({ itemId: String(key), qty: entry });
        return;
      }
      const id = chestItemId(entry) || (key && String(key).indexOf('itm_') === 0 ? String(key) : '');
      if (!id) return;
      out.push({ itemId: id, qty: chestItemQty(entry) });
    };
    if (Array.isArray(raw)) {
      raw.forEach((entry) => push(entry));
      return out;
    }
    if (raw && typeof raw === 'object') {
      if (typeof raw.forEach === 'function' && typeof raw.length === 'number') {
        raw.forEach((entry) => push(entry));
        return out;
      }
      Object.keys(raw).forEach((key) => push(raw[key], key));
    }
    return out;
  }

  function itemQtyInChest(chest, itemId) {
    if (!chest || !itemId) return 0;
    const items = listChestItems(chest);
    let qty = 0;
    for (let i = 0; i < items.length; i++) {
      if (sameItemId(items[i].itemId, itemId)) qty += items[i].qty;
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
        coordSpace: chest.coordSpace || null,
        spriteW: typeof chest.spriteW === 'number' ? chest.spriteW : null,
        spriteH: typeof chest.spriteH === 'number' ? chest.spriteH : null,
        originX: typeof chest.originX === 'number' ? chest.originX : null,
        originY: typeof chest.originY === 'number' ? chest.originY : null,
        onCurrentMap: !currentMapId || !landId || sameMapId(currentMapId, landId),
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

  function readChestPos(chest) {
    const pos = readWorldPos(chest);
    if (!pos) return null;
    if (chest && chest.coordSpace) pos.coordSpace = chest.coordSpace;
    return pos;
  }

  /**
   * Chest positions are the sprite's top-left anchor. The ring, pointer, and
   * hover hit all use the sprite centre. Origin defaults to top-left.
   */
  function chestCenterPos(chest, cam) {
    const raw = readChestPos(chest);
    const pos = normalizeWorldPos(raw, cam);
    if (!pos) return null;
    const w = chest && typeof chest.spriteW === 'number' ? chest.spriteW : 0;
    const h = chest && typeof chest.spriteH === 'number' ? chest.spriteH : 0;
    if (!(w > 0) || !(h > 0)) return pos;
    const ox = chest && typeof chest.originX === 'number' ? chest.originX : 0;
    const oy = chest && typeof chest.originY === 'number' ? chest.originY : 0;
    return { x: pos.x + (0.5 - ox) * w, y: pos.y + (0.5 - oy) * h };
  }

  function cameraNeighborhoodContains(x, y, cam) {
    if (!cam || !(cam.worldWidth > 0) || !(cam.worldHeight > 0)) return false;
    const scrollX = typeof cam.scrollX === 'number' ? cam.scrollX : 0;
    const scrollY = typeof cam.scrollY === 'number' ? cam.scrollY : 0;
    const relX = (x - scrollX) / cam.worldWidth;
    const relY = (y - scrollY) / cam.worldHeight;
    return relX >= -1.5 && relX <= 2.5 && relY >= -1.5 && relY <= 2.5;
  }

  /**
   * Pixels chest nodes expose pixel positions. A raw point under 512 can still
   * be pixels when the camera is looking near the map origin. Scale by 32 only
   * when the raw point is outside the camera neighborhood and the scaled point
   * lands near the camera. Explicit coordSpace "px" never scales.
   */
  function normalizeWorldPos(pos, cam) {
    if (!pos) return null;
    const x = pos.x;
    const y = pos.y;
    // A point already inside the camera view is world pixels. Farm chests on
    // shareRent374197 sit at x 2888–3232, which matches the camera, not tiles.
    if (cameraNeighborhoodContains(x, y, cam)) return { x, y };
    if (pos.coordSpace === 'px' || pos.units === 'px') return { x, y };
    // Coordinates under 512 stay unscaled unless the raw point is outside the
    // camera and only the point scaled by the 32px tile size lands near it.
    const looksLikeTiles = Math.abs(x) < 512 && Math.abs(y) < 512;
    if (looksLikeTiles && cameraNeighborhoodContains(x * 32, y * 32, cam)) {
      return { x: x * 32, y: y * 32 };
    }
    return { x, y };
  }

  /**
   * Saved chest caches can arrive after the live scan and must not wipe a
   * position the scan already resolved. Live fields win when they are present.
   */
  function mergeResolvedChest(live, saved) {
    const base = saved && typeof saved === 'object' ? saved : {};
    const next = live && typeof live === 'object' ? live : {};
    const merged = Object.assign({}, base, next);
    if (typeof next.x !== 'number' && typeof base.x === 'number') {
      merged.x = base.x;
      merged.y = base.y;
      if (base.coordSpace) merged.coordSpace = base.coordSpace;
      if (base.posSource) merged.posSource = base.posSource;
    }
    if ((!Array.isArray(next.items) || next.items.length === 0) && Array.isArray(base.items) && base.items.length) {
      merged.items = base.items;
    }
    return merged;
  }

  /** Keep a scroll container's position across a DOM rebuild. */
  function restoreScrollTop(el, previous) {
    if (!el) return 0;
    const max = Math.max(0, (el.scrollHeight || 0) - (el.clientHeight || 0));
    const next = Math.max(0, Math.min(max, Number(previous) || 0));
    el.scrollTop = next;
    return next;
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
   * Place Storage on the chat panel footprint by default so it never covers
   * the center avatar. Side-by-side docking is allowed only on wide desktops
   * (>= 1500px) and only into the right margin, never left toward the player.
   *
   * panelRect / viewport use CSS pixels: {left, top, width, height} and
   * {width, height}. Returns {left, top, width, height, mode}.
   */
  function dockStorageRect(panelRect, viewport, opts) {
    const hud = (opts && opts.hudTopSafe) || HUD_TOP_SAFE;
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const wideMin = (opts && opts.wideDockMinWidth) || WIDE_DOCK_MIN_WIDTH;

    const panel = panelRect && panelRect.width
      ? panelRect
      : { left: Math.max(EDGE, vw - 304), top: Math.max(hud, vh - 360), width: 296, height: 280 };

    const overlayWidth = panel.width;
    const overlayHeight = Math.max(panel.height, Math.min(420, vh - hud - EDGE));
    let mode = 'overlay';
    let left = panel.left;
    let top = panel.top;
    let width = overlayWidth;
    let height = overlayHeight;

    if (vw >= wideMin) {
      const sideWidth = Math.min(360, Math.max(300, Math.round(vw * 0.2)));
      const sideLeft = panel.left + panel.width + 6;
      const spaceRight = vw - sideLeft - EDGE;
      const staysOffCenter = sideLeft >= vw * CENTER_SAFE_RATIO;
      if (spaceRight >= sideWidth && staysOffCenter) {
        mode = 'beside-right';
        left = sideLeft;
        width = sideWidth;
        height = Math.min(420, Math.max(panel.height, vh - hud - 24));
        top = panel.top;
      }
    }

    left = Math.max(EDGE, Math.min(vw - width - EDGE, left));
    top = Math.max(hud, Math.min(vh - Math.min(height, vh - hud - EDGE) - EDGE, top));
    height = Math.min(height, vh - top - EDGE);
    return { left, top, width, height, mode };
  }

  const CHEST_HIT_WORLD = 42;
  const TOOLTIP_CAP = 0;
  const CHEST_GRID_COLS = 6;

  function chestLabel(chest, mid) {
    if (!chest) return mid ? ('Chest ' + mid) : 'Chest';
    return chest.storageName || chest.entityType || (mid ? ('Chest ' + mid) : 'Chest');
  }

  function chestOnMap(chest, currentMapId) {
    if (!chest) return false;
    if (!currentMapId) return true;
    if (chest.landId == null || chest.landId === '') return true;
    return sameMapId(chest.landId, currentMapId);
  }

  /**
   * Screen positions for every current-map chest in a lookup result.
   * A chest with no world position is skipped, but the others are kept.
   * `skips` records why a match did not get a marker.
   */
  function explainChestHighlights(matches, cam, canvasRect) {
    const targets = [];
    const skips = [];
    (Array.isArray(matches) ? matches : []).forEach((hit) => {
      if (!hit) return;
      if (!hit.onCurrentMap) {
        skips.push({ mid: hit.mid, name: hit.name, reason: 'other-map', landId: hit.landId || null });
        return;
      }
      if (typeof hit.x !== 'number' || typeof hit.y !== 'number') {
        skips.push({ mid: hit.mid, name: hit.name, reason: 'no-position', x: hit.x, y: hit.y });
        return;
      }
      if (!cam || !canvasRect) {
        skips.push({ mid: hit.mid, name: hit.name, reason: !cam ? 'no-camera' : 'no-canvas' });
        return;
      }
      const pos = chestCenterPos(hit, cam);
      if (!pos) {
        skips.push({ mid: hit.mid, name: hit.name, reason: 'bad-position', x: hit.x, y: hit.y });
        return;
      }
      const screen = worldToScreenPoint(pos.x, pos.y, cam, canvasRect);
      if (!screen) {
        skips.push({ mid: hit.mid, name: hit.name, reason: 'no-screen-point' });
        return;
      }
      if (!screen.onScreen) {
        skips.push({ mid: hit.mid, name: hit.name, reason: 'off-screen', x: screen.x, y: screen.y });
        return;
      }
      targets.push({ mid: hit.mid, name: hit.name, x: screen.x, y: screen.y });
    });
    return { targets, skips };
  }

  function chestHighlightTargets(matches, cam, canvasRect) {
    return explainChestHighlights(matches, cam, canvasRect).targets;
  }

  /**
   * Find the current-map chest under a screen pointer.
   * Hitbox is about 28 world units, converted through the live camera frame.
   */
  function chestUnderPointer(chests, currentMapId, pointer, cam, canvasRect, hitWorld) {
    if (!pointer || !cam || !canvasRect) return null;
    const cssPerWorld = (cam.worldWidth > 0 && canvasRect.width > 0)
      ? canvasRect.width / cam.worldWidth
      : 1;
    let best = null;
    const src = chests && typeof chests === 'object' ? chests : {};
    Object.keys(src).forEach((mid) => {
      const chest = src[mid];
      if (!chestOnMap(chest, currentMapId)) return;
      const pos = chestCenterPos(chest, cam);
      if (!pos) return;
      const screen = worldToScreenPoint(pos.x, pos.y, cam, canvasRect);
      if (!screen || !screen.onScreen) return;
      const chestHit = (typeof hitWorld === 'number' && hitWorld > 0)
        ? hitWorld
        : ((chest && typeof chest.hitWorld === 'number' && chest.hitWorld > 0) ? chest.hitWorld : CHEST_HIT_WORLD);
      const chestRadius = Math.max(16, chestHit * cssPerWorld);
      const dist = Math.hypot(pointer.x - screen.x, pointer.y - screen.y);
      if (dist <= chestRadius && (!best || dist < best.dist)) {
        best = { mid: String(mid), chest, screen, dist, radius: chestRadius };
      }
    });
    return best;
  }

  function defaultItemName(itemId) {
    const id = String(itemId || '');
    return id.replace(/^itm_/, '').replace(/_/g, ' ') || id;
  }

  /**
   * Compact hover preview for one chest.
   * Unknown / unscanned chests return a quiet "Open chest to preview" hint.
   */
  function formatChestPreview(chest, opts) {
    const cap = (opts && typeof opts.cap === 'number' && opts.cap > 0) ? opts.cap : TOOLTIP_CAP;
    const nameOf = (opts && typeof opts.nameOf === 'function') ? opts.nameOf : defaultItemName;
    const mid = opts && opts.mid;
    const title = chestLabel(chest, mid);
    const rawItems = chest && chest.items;
    const hasItemData = Array.isArray(rawItems) || (rawItems && typeof rawItems === 'object');
    if (!chest || (!hasItemData && chest.capturedAt == null && chest.source == null)) {
      return { title, lines: [], items: [], more: 0, hint: 'Open this chest once to load its contents', empty: true };
    }
    const items = listChestItems(chest);
    if (items.length === 0) {
      const unknown = !hasItemData || chest.source === 'mapEntity';
      return {
        title,
        lines: [],
        items: [],
        more: 0,
        hint: unknown ? 'Open this chest once to load its contents' : 'Empty',
        empty: true,
      };
    }
    const shown = cap > 0 ? items.slice(0, cap) : items;
    const previewItems = shown.map((it) => {
      const id = it.itemId;
      const qty = it.qty;
      const named = nameOf(id);
      const name = (named && String(named).trim()) || defaultItemName(id) || 'item';
      return { itemId: id, qty, name };
    });
    const lines = previewItems.map((it) => it.name + ' × ' + it.qty);
    return {
      title,
      lines,
      items: previewItems,
      more: cap > 0 ? Math.max(0, items.length - cap) : 0,
      hint: null,
      empty: false,
    };
  }

  /**
   * Hover highlight wins while the pointer is over a Storage item.
   * Leaving the item restores a click-pinned lookup, if one is active.
   */
  function activeHighlightItemId(hoverItemId, pinnedItemId) {
    if (hoverItemId) return hoverItemId;
    return pinnedItemId || null;
  }

  /**
   * Put the land the player is standing in first. Other lands keep their
   * existing sort. Backpack is rendered separately, after every land.
   */
  function orderStorageLocations(sections, currentMapId) {
    const list = Array.isArray(sections) ? sections.slice() : [];
    list.sort((a, b) => {
      const aHere = !!(currentMapId && a && a.landId && sameMapId(a.landId, currentMapId));
      const bHere = !!(currentMapId && b && b.landId && sameMapId(b.landId, currentMapId));
      if (aHere !== bHere) return aHere ? -1 : 1;
      const sortA = a && typeof a.sort === 'number' ? a.sort : 99;
      const sortB = b && typeof b.sort === 'number' ? b.sort : 99;
      if (sortA !== sortB) return sortA - sortB;
      return String((a && a.label) || '').localeCompare(String((b && b.label) || ''));
    });
    return list;
  }

  /**
   * A live entity is storage when the game marks its type as storage, or when it
   * carries a storage component with slots. Trash is storage too, but transient,
   * and is left out. Names such as "chest" are not required.
   */
  /**
   * Live map chests on a logged-in farm often have no `storage` field.
   * The game library still marks those type ids as storage. Player chest
   * records use a different mid and point at the map chest with mapEntity_id.
   */
  function mapEntityIdForChest(playerEntity, fallbackMid) {
    if (playerEntity && playerEntity.mapEntity_id) return String(playerEntity.mapEntity_id);
    return fallbackMid != null ? String(fallbackMid) : '';
  }

  function isStorageContainer(entity, libraryEntry) {
    if (!entity && !libraryEntry) return false;
    const lib = libraryEntry && typeof libraryEntry === 'object' ? libraryEntry : null;
    const live = entity && typeof entity === 'object' ? entity : null;
    const storage = (live && live.storage) || (lib && lib.storage) || null;
    if (storage && storage.transient) return false;
    const type = (lib && lib.type) || (live && (live.entityType || live.type)) || '';
    if (String(type) === 'storage') return true;
    if (!storage || typeof storage !== 'object') return false;
    if (storage.slots) return true;
    if (typeof storage.slotCount === 'number' && storage.slotCount > 0) return true;
    if (typeof storage.size === 'number' && storage.size > 0) return true;
    return false;
  }

  function chestMarkerSize(cam, canvasRect) {
    const cssPerWorld = (cam && canvasRect && cam.worldWidth > 0 && canvasRect.width > 0)
      ? canvasRect.width / cam.worldWidth
      : 1;
    return Math.max(46, Math.min(88, Math.round(30 * cssPerWorld)));
  }

  function shortItemName(name) {
    const text = String(name || '').trim();
    if (!text) return 'item';
    const first = text.split(/\s+/)[0];
    return first.length > 8 ? first.slice(0, 8) : first;
  }

  function chestTooltipRect(anchor, size, viewport) {
    const vw = viewport && viewport.width ? viewport.width : 1280;
    const vh = viewport && viewport.height ? viewport.height : 720;
    const w = size && size.width ? size.width : 160;
    const h = size && size.height ? size.height : 72;
    let left = (anchor && anchor.x ? anchor.x : 0) - w / 2;
    let top = (anchor && anchor.y ? anchor.y : 0) - h - 18;
    left = Math.max(8, Math.min(vw - w - 8, left));
    top = Math.max(8, Math.min(vh - h - 8, top));
    return { left, top, width: w, height: h };
  }

  return {
    HUD_TOP_SAFE,
    WIDE_DOCK_MIN_WIDTH,
    CHEST_HIT_WORLD,
    TOOLTIP_CAP,
    CHEST_GRID_COLS,
    normalizeItemId,
    sameItemId,
    canonicalMapId,
    sameMapId,
    chestItemId,
    listChestItems,
    itemQtyInChest,
    findChestsWithItem,
    readWorldPos,
    readChestPos,
    chestCenterPos,
    normalizeWorldPos,
    mergeResolvedChest,
    restoreScrollTop,
    worldToScreenPoint,
    dockStorageRect,
    chestLabel,
    chestOnMap,
    chestHighlightTargets,
    explainChestHighlights,
    chestUnderPointer,
    formatChestPreview,
    chestTooltipRect,
    activeHighlightItemId,
    orderStorageLocations,
    isStorageContainer,
    mapEntityIdForChest,
    chestMarkerSize,
    shortItemName,
  };
});
