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
  const panel = { left: 1062, top: 220, width: 296, height: 280 };
  const dock = storage.dockStorageRect(panel, { width: 1366, height: 768 }, { hudTopSafe: 72 });
  assert.strictEqual(dock.mode, 'overlay');
  assert.strictEqual(dock.left, panel.left);
  assert.strictEqual(dock.width, panel.width);
  assert.ok(dock.top >= 72, 'storage should stay below the HUD safe area');
  assert.ok(dock.left > 1366 * 0.5, 'storage should stay on the chat side, not the center avatar');
});

test('wide desktops overlay storage on the slim side panel when it is already at the edge', () => {
  const panel = { left: 1616, top: 240, width: 296, height: 280 };
  const dock = storage.dockStorageRect(panel, { width: 1920, height: 1080 }, { hudTopSafe: 72 });
  assert.strictEqual(dock.mode, 'overlay');
  assert.strictEqual(dock.left, panel.left);
  assert.ok(dock.left > 1920 * 0.7, 'storage should stay tucked to the side edge');
});

test('overlays the chat panel when a wide right dock would leave the viewport', () => {
  const dock = storage.dockStorageRect(
    { left: 1296, top: 180, width: 296, height: 280 },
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

test('normalizeWorldPos keeps pixel coords under 512 when they sit in the camera view', () => {
  const cam = { scrollX: 0, scrollY: 0, worldWidth: 1366, worldHeight: 768 };
  const pos = storage.normalizeWorldPos({ x: 400, y: 300 }, cam);
  assert.deepStrictEqual(pos, { x: 400, y: 300 });
  const marked = storage.normalizeWorldPos({ x: 400, y: 300, coordSpace: 'px' }, cam);
  assert.deepStrictEqual(marked, { x: 400, y: 300 });
});

test('normalizeWorldPos converts tile coords when only the scaled point meets the camera', () => {
  const cam = { scrollX: 2000, scrollY: 1800, worldWidth: 1366, worldHeight: 768 };
  const pos = storage.normalizeWorldPos({ x: 70, y: 60 }, cam);
  assert.deepStrictEqual(pos, { x: 2240, y: 1920 });
});

test('restoreScrollTop keeps the Storage list position across a rebuild', () => {
  const el = { scrollTop: 0, scrollHeight: 640, clientHeight: 180 };
  assert.strictEqual(storage.restoreScrollTop(el, 175), 175);
  assert.strictEqual(el.scrollTop, 175);
  assert.strictEqual(storage.restoreScrollTop(el, 9999), 460);
});

test('readWorldPos accepts Phaser x/y and Colyseus position objects', () => {
  assert.deepStrictEqual(storage.readWorldPos({ x: 12, y: 34 }), { x: 12, y: 34 });
  assert.deepStrictEqual(storage.readWorldPos({ position: { x: 5, y: 6 } }), { x: 5, y: 6 });
  assert.strictEqual(storage.readWorldPos({}), null);
});

test('hover preview hits the current-map chest and formats item quantities', () => {
  const chests = {
    here: {
      storageName: 'Seed chest',
      landId: 'shareRent',
      x: 160,
      y: 96,
      capturedAt: 1,
      source: 'selfPlayer',
      items: [{ itemId: 'itm_popberry', qty: 7 }, { itemId: 'itm_wood', qty: 2 }],
    },
    away: {
      storageName: 'Other land chest',
      landId: 'pixelsNFTFarm-12',
      x: 160,
      y: 96,
      capturedAt: 1,
      items: [{ itemId: 'itm_popberry', qty: 99 }],
    },
  };
  const cam = { scrollX: 100, scrollY: 50, worldWidth: 200, worldHeight: 100 };
  const canvas = { left: 0, top: 0, width: 400, height: 200 };
  const screen = storage.worldToScreenPoint(160, 96, cam, canvas);
  const hit = storage.chestUnderPointer(chests, 'shareRent', { x: screen.x, y: screen.y }, cam, canvas);
  assert.ok(hit);
  assert.strictEqual(hit.mid, 'here');
  const preview = storage.formatChestPreview(hit.chest, {
    mid: hit.mid,
    nameOf: (id) => id === 'itm_popberry' ? 'Popberry' : 'Wood',
  });
  assert.strictEqual(preview.title, 'Seed chest');
  assert.deepStrictEqual(preview.lines, ['Popberry × 7', 'Wood × 2']);
  assert.deepStrictEqual(preview.items, [
    { itemId: 'itm_popberry', qty: 7, name: 'Popberry' },
    { itemId: 'itm_wood', qty: 2, name: 'Wood' },
  ]);
  assert.strictEqual(preview.more, 0);

  const miss = storage.chestUnderPointer(chests, 'shareRent', { x: screen.x + 80, y: screen.y + 80 }, cam, canvas);
  assert.strictEqual(miss, null);
  const otherMap = storage.chestUnderPointer(chests, 'pixelsNFTFarm-99', { x: screen.x, y: screen.y }, cam, canvas);
  assert.strictEqual(otherMap, null);
});

test('unscanned chest preview stays a quiet hint', () => {
  const preview = storage.formatChestPreview({ storageName: 'Locked chest' }, { mid: 'z9' });
  assert.strictEqual(preview.hint, 'Open this chest once to load its contents');
  assert.strictEqual(preview.lines.length, 0);
  assert.deepStrictEqual(preview.items, []);
});

test('live Pixels chest slots still preview names and match storage lookup', () => {
  const chest = {
    storageName: 'Chest 101',
    landId: 'shareInterior',
    x: 1880,
    y: 1340,
    coordSpace: 'px',
    capturedAt: 1,
    source: 'selfPlayer',
    items: [
      { item: { id: 'itm_popberryFruit' }, quantity: 6 },
      { item: 'itm_stick', quantity: 2 },
      { id: 'itm_unknownLiveCrop', qty: 1 },
    ],
  };
  const preview = storage.formatChestPreview(chest, {
    mid: '101',
    nameOf: (id) => id === 'itm_popberryFruit' ? 'Popberry' : (id === 'itm_stick' ? 'Stick' : ''),
  });
  assert.deepStrictEqual(preview.lines, ['Popberry × 6', 'Stick × 2', 'unknownLiveCrop × 1']);
  assert.strictEqual(preview.items[0].itemId, 'itm_popberryFruit');
  assert.strictEqual(preview.items[0].name, 'Popberry');
  assert.ok(preview.lines.every((line) => line.trim() && !/^×/.test(line.trim())));
  assert.strictEqual(storage.itemQtyInChest(chest, 'itm_popberryFruit'), 6);
  const hits = storage.findChestsWithItem({ 101: chest }, 'itm_popberryFruit', 'shareInterior');
  assert.strictEqual(hits.length, 1);
  assert.strictEqual(hits[0].qty, 6);
});

test('zoomed live camera still hits a map-pixel chest', () => {
  const chests = {
    101: {
      storageName: 'Chest 101',
      landId: 'shareInterior',
      x: 1880,
      y: 1340,
      coordSpace: 'px',
      capturedAt: 1,
      items: [{ item: { id: 'itm_popberryFruit' }, quantity: 6 }],
    },
  };
  const cam = { scrollX: 1600, scrollY: 1200, worldWidth: 668, worldHeight: 292.5 };
  const canvas = { left: 0, top: 0, width: 1336, height: 585 };
  const screen = storage.worldToScreenPoint(1880, 1340, cam, canvas);
  const hit = storage.chestUnderPointer(chests, 'shareInterior', { x: screen.x, y: screen.y }, cam, canvas);
  assert.ok(hit);
  assert.strictEqual(hit.mid, '101');
});

test('current land storage sorts ahead of other lands', () => {
  const sections = [
    { label: 'Speck — outside', landId: 'shareRent', sort: 0 },
    { label: 'Speck — inside', landId: 'shareInterior', sort: 1 },
    { label: 'Land 12 — outside', landId: 'pixelsNFTFarm-12', sort: 22 },
  ];
  const ordered = storage.orderStorageLocations(sections, 'shareInterior');
  assert.deepStrictEqual(ordered.map((s) => s.label), [
    'Speck — inside',
    'Speck — outside',
    'Land 12 — outside',
  ]);
});

test('hover highlight overrides a pinned lookup and restores it on leave', () => {
  assert.strictEqual(storage.activeHighlightItemId('itm_wood', 'itm_popberry'), 'itm_wood');
  assert.strictEqual(storage.activeHighlightItemId(null, 'itm_popberry'), 'itm_popberry');
  assert.strictEqual(storage.activeHighlightItemId(null, null), null);
});

test('storage containers are identified by type or slots, not by a chest name', () => {
  assert.strictEqual(storage.isStorageContainer(
    { entity: 'ent_neonchest', storage: { slots: {}, slotCount: 24 } },
    { type: 'storage', storage: { slotCount: 24, transient: false } }
  ), true);
  assert.strictEqual(storage.isStorageContainer(
    { entity: 'ent_xmasStorage_24' },
    { type: 'storage', storage: { slotCount: 36, transient: false } }
  ), true);
  assert.strictEqual(storage.isStorageContainer(
    { entity: 'ent_trash', storage: { slots: {}, transient: true } },
    { type: 'storage', storage: { slotCount: 6, transient: true } }
  ), false);
  assert.strictEqual(storage.isStorageContainer(
    { entity: 'ent_windmill' },
    { type: 'generic' }
  ), false);
});

test('a non-standard storage chest still previews and highlights from live slot data', () => {
  const chest = {
    entityType: 'ent_neonchest',
    landId: 'shareInterior',
    x: 1880,
    y: 1340,
    coordSpace: 'px',
    capturedAt: 1,
    source: 'mapEntity',
    items: [
      { item: { id: 'itm_popberryFruit' }, quantity: 151 },
      { item: { id: 'itm_stick' }, quantity: 4 },
    ],
  };
  const preview = storage.formatChestPreview(chest, {
    mid: 'neon-1',
    nameOf: (id) => id === 'itm_popberryFruit' ? 'Popberry' : 'Stick',
  });
  assert.strictEqual(preview.title, 'ent_neonchest');
  assert.strictEqual(preview.items.length, 2);
  assert.strictEqual(preview.items[0].qty, 151);
  assert.strictEqual(storage.itemQtyInChest(chest, 'itm_popberryFruit'), 151);
  const hits = storage.findChestsWithItem({ 'neon-1': chest }, 'itm_popberryFruit', 'shareInterior');
  assert.strictEqual(hits.length, 1);
  const many = [];
  for (let i = 0; i < 12; i++) many.push({ itemId: 'itm_stick', qty: i + 1 });
  const wide = storage.formatChestPreview({ items: many, capturedAt: 1, source: 'selfPlayer' }, { mid: 'big' });
  assert.strictEqual(wide.items.length, 12);
  assert.strictEqual(wide.more, 0);
  assert.strictEqual(storage.shortItemName('Giant Gummy Chest'), 'Giant');
});

test('chest highlight marker stays readable as camera zoom changes', () => {
  const canvas = { width: 1336, height: 585 };
  const zoomedOut = storage.chestMarkerSize({ worldWidth: 1336 }, canvas);
  const zoomedIn = storage.chestMarkerSize({ worldWidth: 668 }, canvas);
  assert.ok(zoomedIn > zoomedOut);
  assert.ok(zoomedOut >= 46);
  assert.ok(zoomedIn <= 88);
});

test('an item spread across regular and special chests highlights every current-map chest', () => {
  const chests = {
    wood: {
      entityType: 'ent_storageChest',
      storageName: 'Wood chest',
      landId: 'shareInterior',
      x: 1760, y: 1300, coordSpace: 'px',
      items: [{ item: { id: 'itm_popberryFruit' }, quantity: 12 }],
    },
    neon: {
      entityType: 'ent_neonchest',
      storageName: 'Neon Zone chest',
      landId: 'shareInterior',
      x: 1900, y: 1360, coordSpace: 'px',
      items: [{ item: { id: 'itm_popberryFruit' }, quantity: 151 }],
    },
    xmas: {
      entityType: 'ent_xmasStorage_24',
      storageName: 'Christmas chest',
      landId: 'shareInterior',
      x: 2040, y: 1280, coordSpace: 'px',
      items: [{ item: { id: 'itm_popberryFruit' }, quantity: 8 }],
    },
    away: {
      entityType: 'ent_storageChest',
      landId: 'shareRent',
      x: 1760, y: 1300, coordSpace: 'px',
      items: [{ item: { id: 'itm_popberryFruit' }, quantity: 99 }],
    },
  };
  const hits = storage.findChestsWithItem(chests, 'itm_popberryFruit', 'shareInterior');
  assert.strictEqual(hits.filter((hit) => hit.onCurrentMap).length, 3);
  const cam = { scrollX: 1600, scrollY: 1200, worldWidth: 668, worldHeight: 292.5 };
  const canvas = { left: 0, top: 0, width: 1336, height: 585 };
  const markers = storage.chestHighlightTargets(hits, cam, canvas);
  assert.strictEqual(markers.length, 3);
  assert.deepStrictEqual(markers.map((m) => m.mid).sort(), ['neon', 'wood', 'xmas']);
});

test('live farm ids still match when case or farm alias differs', () => {
  const chests = {
    xmas: {
      entityType: 'ent_xmasStorage_24',
      storageName: 'Christmas chest',
      landId: 'ShareInterior',
      x: 2040, y: 1280, coordSpace: 'px',
      capturedAt: 1,
      source: 'mapEntity',
      items: [{ itemId: 'itm_popberryfruit', qty: 8 }],
    },
    farm: {
      entityType: 'ent_storageChest',
      storageName: 'Land chest',
      landId: 'farmLand12',
      x: 400, y: 300, coordSpace: 'px',
      items: [
        { item: { id: 'itm_Stick' }, quantity: '3' },
        { item: { id: 'itm_Stick' }, quantity: 2 },
      ],
    },
  };
  const hits = storage.findChestsWithItem(chests, 'itm_popberryFruit', 'shareInterior');
  assert.strictEqual(hits.length, 1);
  assert.strictEqual(hits[0].mid, 'xmas');
  assert.strictEqual(hits[0].onCurrentMap, true);
  const cam = { scrollX: 1600, scrollY: 1200, worldWidth: 668, worldHeight: 292.5 };
  const canvas = { left: 0, top: 0, width: 1336, height: 585 };
  const screen = storage.worldToScreenPoint(2040, 1280, cam, canvas);
  const hover = storage.chestUnderPointer(chests, 'shareInterior', { x: screen.x, y: screen.y }, cam, canvas);
  assert.ok(hover, 'hover should hit a chest whose land id differs only by case');
  assert.strictEqual(hover.mid, 'xmas');

  const stick = storage.findChestsWithItem(chests, 'itm_stick', 'pixelsNFTFarm-12');
  assert.strictEqual(stick.length, 1);
  assert.strictEqual(stick[0].qty, 5);
  assert.strictEqual(stick[0].onCurrentMap, true);
});

test('a chest with no position is reported instead of silently dropping the highlight', () => {
  const hits = storage.findChestsWithItem({
    cotton: {
      storageName: 'Cotton chest',
      landId: 'shareInterior',
      items: [{ itemId: 'itm_cotton', qty: 9 }],
    },
  }, 'itm_cotton', 'shareInterior');
  const explained = storage.explainChestHighlights(hits, { scrollX: 0, scrollY: 0, worldWidth: 100, worldHeight: 100 }, { left: 0, top: 0, width: 100, height: 100 });
  assert.strictEqual(explained.targets.length, 0);
  assert.strictEqual(explained.skips[0].reason, 'no-position');
});

test('a chest whose slots have not loaded asks the player to open it', () => {
  const preview = storage.formatChestPreview({
    storageName: 'Gummy chest',
    source: 'mapEntity',
    capturedAt: 1,
    items: [],
  }, { mid: 'gummy' });
  assert.strictEqual(preview.hint, 'Open this chest once to load its contents');
  assert.deepStrictEqual(preview.items, []);
});

test('655c303 farm log chests highlight and preview from world-pixel room positions', () => {
  const cam = { scrollX: 2830, scrollY: 2957, worldWidth: 684, worldHeight: 299 };
  const canvas = { left: 0, top: 0, width: 1367, height: 598 };
  const chests = {
    '677b5102015d8a074d6a30c1': {
      entityType: 'ent_xmasStorage_24', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '677b4fef015d8a074d6a086f', x: 3104, y: 3112, posSource: 'room',
      items: [{ itemId: 'itm_cloverSeeds', qty: 78 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
    '69858812c4f7fe76522c3d7d': {
      entityType: 'ent_neonchest', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '6985880bc4f7fe76522c3d71', x: 3232, y: 3120, posSource: 'room',
      items: [{ itemId: 'itm_roughstone_03', qty: 74 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
    '6a44e646f7c47a7272abb436': {
      entityType: 'ent_woodchest_02', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '6a44e630f7c47a7272abb3eb', x: 2888, y: 3048, posSource: 'room',
      items: [{ itemId: 'itm_infiniportable', qty: 10 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
    '6a44e66af7c47a7272abb4b6': {
      entityType: 'ent_woodchest_02', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '6a44e631f7c47a7272abb3ed', x: 2920, y: 3048, posSource: 'room',
      items: [{ itemId: 'itm_silkfiber', qty: 31 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
    '6a4551d541d51cd9dc07f867': {
      entityType: 'ent_woodchest_02', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '6a44e635f7c47a7272abb41d', x: 2984, y: 3048, posSource: 'room',
      items: [{ itemId: 'itm_tatoseeds', qty: 229 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
    '6a45522741d51cd9dc07f955': {
      entityType: 'ent_woodchest_02', landId: 'shareRent374197', source: 'selfPlayer',
      mapEntityId: '6a44e633f7c47a7272abb41a', x: 2952, y: 3048, posSource: 'room',
      items: [{ itemId: 'itm_cubecumber', qty: 52 }, { itemId: 'itm_farmShare', qty: 1 }],
    },
  };

  const stale = storage.mergeResolvedChest(chests['677b5102015d8a074d6a30c1'], {
    entityType: 'ent_xmasStorage_24', landId: 'shareRent374197', source: 'selfPlayer',
    items: [{ itemId: 'itm_cloverSeeds', qty: 78 }],
  });
  assert.strictEqual(stale.x, 3104);
  assert.strictEqual(stale.y, 3112);

  const hits = storage.findChestsWithItem(chests, 'itm_farmShare', 'shareRent374197');
  assert.strictEqual(hits.length, 6);
  const explained = storage.explainChestHighlights(hits, cam, canvas);
  assert.strictEqual(explained.skips.length, 0);
  assert.strictEqual(explained.targets.length, 6);

  Object.keys(chests).forEach((mid) => {
    const chest = chests[mid];
    const world = storage.normalizeWorldPos({ x: chest.x, y: chest.y }, cam);
    assert.deepStrictEqual(world, { x: chest.x, y: chest.y });
    const screen = storage.worldToScreenPoint(world.x, world.y, cam, canvas);
    assert.strictEqual(screen.onScreen, true);
    const hover = storage.chestUnderPointer(chests, 'shareRent374197', { x: screen.x, y: screen.y }, cam, canvas);
    assert.ok(hover, 'hover should open ' + mid);
    assert.strictEqual(hover.mid, mid);
    const preview = storage.formatChestPreview(hover.chest, { mid });
    assert.ok(preview.items.length > 0);
  });
});

test('shareRent374197 map chests classify from the library and hover from tile positions', () => {
  const library = {
    ent_xmasStorage_24: { type: 'storage', storage: { slotCount: 36, transient: false } },
    ent_neonchest: { type: 'storage', storage: { slotCount: 24, transient: false } },
    ent_woodchest_02: { type: 'storage', storage: { slotCount: 10, transient: false } },
  };
  const mapEntities = {
    '677b4fef015d8a074d6a086f': { mid: '677b4fef015d8a074d6a086f', entity: 'ent_xmasStorage_24', position: { x: 84, y: 88 } },
    '6985880bc4f7fe76522c3d71': { mid: '6985880bc4f7fe76522c3d71', entity: 'ent_neonchest', position: { x: 86, y: 90 } },
    '6a44e630f7c47a7272abb3eb': { mid: '6a44e630f7c47a7272abb3eb', entity: 'ent_woodchest_02', position: { x: 88, y: 87 } },
  };
  Object.keys(mapEntities).forEach((mid) => {
    const ent = mapEntities[mid];
    assert.strictEqual(ent.storage, undefined);
    assert.strictEqual(storage.isStorageContainer(ent, library[ent.entity]), true);
    assert.strictEqual(storage.mapEntityIdForChest({ mapEntity_id: mid }, 'player-mid'), mid);
  });

  const chests = {
    playerXmas: {
      entityType: 'ent_xmasStorage_24', landId: 'shareRent374197', mapEntityId: '677b4fef015d8a074d6a086f',
      x: 84, y: 88, coordSpace: 'tile',
      items: [{ item: 'itm_tatoseeds', quantity: 4 }],
    },
    playerNeon: {
      entityType: 'ent_neonchest', landId: 'shareRent374197', mapEntityId: '6985880bc4f7fe76522c3d71',
      x: 86, y: 90, coordSpace: 'tile',
      items: [{ item: 'itm_tatoseeds', quantity: 2 }, { item: 'itm_cubecumber', quantity: 6 }],
    },
    playerWood: {
      entityType: 'ent_woodchest_02', landId: 'shareRent374197', mapEntityId: '6a44e630f7c47a7272abb3eb',
      x: 88, y: 87, coordSpace: 'tile',
      items: [{ item: 'itm_tatoseeds', quantity: 1 }],
    },
  };
  const hits = storage.findChestsWithItem(chests, 'itm_tatoseeds', 'shareRent374197');
  assert.strictEqual(hits.length, 3);
  const cam = { scrollX: 2640, scrollY: 2774, worldWidth: 854, worldHeight: 598 };
  const canvas = { left: 0, top: 0, width: 854, height: 598 };
  const explained = storage.explainChestHighlights(hits, cam, canvas);
  assert.strictEqual(explained.targets.length, 3);
  assert.strictEqual(explained.skips.length, 0);

  const neon = storage.worldToScreenPoint(86 * 32, 90 * 32, cam, canvas);
  const hover = storage.chestUnderPointer(chests, 'shareRent374197', { x: neon.x, y: neon.y }, cam, canvas);
  assert.ok(hover, 'hover should hit the neon chest from its tile position');
  assert.strictEqual(hover.mid, 'playerNeon');
  const preview = storage.formatChestPreview(hover.chest, { mid: hover.mid });
  assert.strictEqual(preview.items.length, 2);
});

test('highlight and hover use the chest sprite centre, not the top-left anchor', () => {
  const cam = { scrollX: 0, scrollY: 0, worldWidth: 320, worldHeight: 320 };
  const canvas = { left: 0, top: 0, width: 320, height: 320 };
  const chests = {
    wood: {
      storageName: 'Wood chest', landId: 'shareInterior',
      x: 64, y: 80, coordSpace: 'px',
      spriteW: 32, spriteH: 32, originX: 0, originY: 0,
      items: [{ itemId: 'itm_silkfiber', qty: 31 }],
    },
    xmas: {
      storageName: 'Christmas chest', landId: 'shareInterior',
      x: 160, y: 80, coordSpace: 'px',
      spriteW: 32, spriteH: 40, originX: 0, originY: 0,
      items: [{ itemId: 'itm_cloverSeeds', qty: 78 }],
    },
  };
  const woodCenter = storage.chestCenterPos(chests.wood, cam);
  assert.deepStrictEqual(woodCenter, { x: 80, y: 96 });
  const xmasCenter = storage.chestCenterPos(chests.xmas, cam);
  assert.deepStrictEqual(xmasCenter, { x: 176, y: 100 });

  const hits = storage.findChestsWithItem(chests, 'itm_silkfiber', 'shareInterior');
  const markers = storage.chestHighlightTargets(hits, cam, canvas);
  assert.strictEqual(markers.length, 1);
  assert.strictEqual(markers[0].x, 80);
  assert.strictEqual(markers[0].y, 96);

  const hover = storage.chestUnderPointer(chests, 'shareInterior', { x: 80, y: 96 }, cam, canvas);
  assert.ok(hover);
  assert.strictEqual(hover.mid, 'wood');
  const preview = storage.formatChestPreview(hover.chest, { mid: hover.mid });
  assert.strictEqual(preview.items[0].qty, 31);
});

test('chest tooltip clamps inside the viewport above the chest', () => {
  const box = storage.chestTooltipRect({ x: 20, y: 30 }, { width: 160, height: 72 }, { width: 1366, height: 768 });
  assert.ok(box.left >= 8);
  assert.ok(box.top >= 8);
  assert.ok(box.left + box.width <= 1366 - 8);
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
