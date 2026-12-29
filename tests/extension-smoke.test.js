#!/usr/bin/env node
/**
 * Extension smoke tests for Chrome Web Store readiness.
 *
 * Run: node tests/extension-smoke.test.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('✓', name);
    passed++;
  } catch (err) {
    console.error('✗', name);
    console.error(' ', err && err.message ? err.message : err);
    failed++;
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function existsExt(rel) {
  const abs = path.join(EXT, rel);
  return fs.existsSync(abs) && fs.statSync(abs).isFile();
}

const manifest = JSON.parse(read('extension/manifest.json'));
const contentJs = read('extension/content.js');
const injectedJs = read('extension/injected.js');

test('manifest.json is valid MV3 with required fields', () => {
  assert.strictEqual(manifest.manifest_version, 3);
  assert.ok(manifest.name && manifest.name.trim(), 'name is required');
  assert.ok(manifest.version && /^\d+(\.\d+){0,3}$/.test(manifest.version), 'version is required');
  assert.ok(manifest.description && manifest.description.trim(), 'description is required');
  assert.ok(manifest.icons && manifest.icons['16'] && manifest.icons['48'] && manifest.icons['128']);
  assert.ok(Array.isArray(manifest.permissions) && manifest.permissions.includes('storage'));
});

test('all manifest icons, content scripts, and web_accessible_resources exist', () => {
  for (const size of ['16', '48', '128']) {
    assert.ok(existsExt(manifest.icons[size]), 'missing icon ' + manifest.icons[size]);
  }
  for (const entry of manifest.content_scripts || []) {
    for (const jsFile of entry.js || []) {
      assert.ok(existsExt(jsFile), 'missing content script ' + jsFile);
    }
  }
  for (const group of manifest.web_accessible_resources || []) {
    for (const resource of group.resources || []) {
      assert.ok(existsExt(resource), 'missing web_accessible_resource ' + resource);
    }
  }
});

test('content.js and injected.js pass node --check', () => {
  execFileSync(process.execPath, ['--check', path.join(EXT, 'content.js')], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', path.join(EXT, 'injected.js')], { stdio: 'pipe' });
});

test('injected.js has no hardcoded ver=10.5 library pin', () => {
  assert.ok(!injectedJs.includes('ver=10.5'), 'hardcoded ver=10.5 is still present');
  assert.ok(injectedJs.includes('/v1/game/library?tenant=pixels&ver='), 'library URL should still send a ver query');
  assert.ok(injectedJs.includes('_resolveGameLibraryVersion'), 'library version should be resolved dynamically');
});

test('persona IDs pixin, goat, and cat stay consistent', () => {
  assert.ok(contentJs.includes("['pixin', 'goat', 'cat']"), 'persona allow-list missing');
  assert.ok(contentJs.includes("data-persona=\"pixin\""));
  assert.ok(contentJs.includes("data-persona=\"goat\""));
  assert.ok(contentJs.includes("data-persona=\"cat\""));
  assert.ok(contentJs.includes("PERSONA_DISPLAY_NAMES = { pixin: 'Pixin', goat: 'Royagi', cat: 'Nyanko' }"));
});

test('API backend URL stays HTTPS https://www.pixelsdojo.xyz/api/companion', () => {
  const expected = 'https://www.pixelsdojo.xyz/api/companion';
  assert.ok(contentJs.includes("const BACKEND_URL = '" + expected + "'"));
  assert.ok(injectedJs.includes("const _BACKEND_URL = '" + expected + "'"));
  assert.ok(!contentJs.includes('http://www.pixelsdojo.xyz/api/companion'));
  assert.ok(!injectedJs.includes('http://www.pixelsdojo.xyz/api/companion'));
});

test('debug logging stays gated behind debug mode', () => {
  for (const [label, src] of [['content.js', contentJs], ['injected.js', injectedJs]]) {
    assert.ok(src.includes("localStorage.getItem('pxCompanionDebug') === '1'"), label + ' missing pxCompanionDebug gate');
    assert.ok(src.includes('window.PX_COMPANION_DEBUG === true'), label + ' missing PX_COMPANION_DEBUG gate');
    assert.ok(/log:\s*function\s*\(\)\s*\{[\s\S]*pxCompanionDebug/.test(src), label + ' console.log is not wrapped');
  }
  assert.ok(injectedJs.includes("console.log(TAG, '[market] _fetchLibItems: library ver'"),
    'library version log should use gated console.log');
});

test('verbosity values quiet, normal, and chatty are defined with default normal', () => {
  assert.ok(contentJs.includes("const VERBOSITY_VALUES = ['quiet', 'normal', 'chatty']"));
  assert.ok(contentJs.includes("let companionVerbosity = 'normal'"));
  assert.ok(contentJs.includes("let currentVerbosity = 'normal'"));
  assert.ok(contentJs.includes('data-verbosity="quiet"'));
  assert.ok(contentJs.includes('data-verbosity="normal"'));
  assert.ok(contentJs.includes('data-verbosity="chatty"'));
  assert.ok(contentJs.includes('function normalizeVerbosity(value)'));
});

test('verbosity preference persists in chrome.storage.local', () => {
  assert.ok(contentJs.includes("storageGetKey('companionVerbosity')"), 'verbosity should load from storage');
  assert.ok(contentJs.includes("storageSetKey('companionVerbosity', next)"), 'verbosity should save to storage');
  assert.ok(contentJs.includes('function loadVerbosity()'));
  assert.ok(contentJs.includes('function saveVerbosity(v)'));
});

test('companion requests include verbosity and stay backward compatible', () => {
  assert.ok(contentJs.includes("'&verbosity=' + encodeURIComponent(companionVerbosity)"),
    'backendUrl should send verbosity as a query flag');
  assert.ok(contentJs.includes('verbosity:     currentVerbosity'),
    '/ask payload should include verbosity');
  assert.ok(contentJs.includes("const BACKEND_URL = 'https://www.pixelsdojo.xyz/api/companion'"));
});

test('extension version is 0.3.6 in manifest and injected.js', () => {
  assert.strictEqual(manifest.version, '0.3.6');
  assert.ok(injectedJs.includes("const _EXT_VERSION = '0.3.6'"));
});

test('land finder uploads and land snapshot storage are removed', () => {
  for (const [label, src] of [['content.js', contentJs], ['injected.js', injectedJs]]) {
    assert.ok(!src.includes('land-report'), label + ' still mentions land-report');
    assert.ok(!src.includes('landSnapshot'), label + ' still mentions landSnapshot');
    assert.ok(!src.includes('/api/land-report'), label + ' still posts land reports');
  }
  assert.ok(!contentJs.includes('landSnapshots'), 'content.js should not store landSnapshots');
  assert.ok(!injectedJs.includes('shapeLandSnapshot'), 'injected.js should not shape land snapshots');
  assert.ok(!injectedJs.includes('readIndustryState'), 'injected.js should not scan land industries for reports');
  assert.ok(!injectedJs.includes('readSoilState'), 'injected.js should not scan soil for land reports');
  assert.ok(!injectedJs.includes('readMapPermissions'), 'injected.js should not read map permissions for land reports');
  assert.ok(injectedJs.includes('_readStaticsProp'), 'crop timer statics reader should stay');
  assert.ok(injectedJs.includes('_scanStaticsCraftTimers'), 'crop timer scan should stay');
  assert.ok(contentJs.includes('findChestsWithItem'), 'chest finder should stay');
});

test('coexist and marketplace helper scripts are packaged', () => {
  assert.ok(existsExt('coexist-hooks.js'));
  assert.ok(existsExt('market-filter.js'));
  assert.ok(existsExt('storage-lookup.js'));
  assert.ok(existsExt('companion-layout.js'));
  assert.ok(existsExt('companion-scroll.js'));
  assert.ok(manifest.content_scripts[0].js[0] === 'companion-scroll.js', 'wheel guard must load at document_start before the UI');
  const wars = (manifest.web_accessible_resources || []).flatMap(g => g.resources || []);
  assert.ok(wars.includes('coexist-hooks.js'));
  assert.ok(wars.includes('market-filter.js'));
  execFileSync(process.execPath, ['--check', path.join(EXT, 'coexist-hooks.js')], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', path.join(EXT, 'market-filter.js')], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', path.join(EXT, 'storage-lookup.js')], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', path.join(EXT, 'companion-layout.js')], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', path.join(EXT, 'companion-scroll.js')], { stdio: 'pipe' });
});

test('network hooks chain and re-wrap instead of capturing fetch once', () => {
  assert.ok(injectedJs.includes('PxCompanionCoexist'), 'injected.js should use coexistence helpers');
  assert.ok(injectedJs.includes('installNetworkHooks'), 'injected.js should install chaining hooks');
  assert.ok(injectedJs.includes('findGameplayScene'), 'injected.js should find the gameplay scene robustly');
  assert.ok(!injectedJs.includes('const _origFetch = window.fetch;'),
    'fetch should no longer be captured once without re-chaining');
});

test('companion chat panel default size is compact', () => {
  assert.ok(contentJs.includes('width: min(296px, calc(100vw - 24px))'), 'panel width should stay slim and side-tucked');
  assert.ok(contentJs.includes('clampPanelToViewport'), 'panel should clamp inside the viewport');
  assert.ok(contentJs.includes('px-sprite-shown'), 'Torii launcher should hide whenever Pixin is visible');
  assert.ok(contentJs.includes('syncToriiVisibility'), 'Torii visibility should follow spriteShown');
  assert.ok(contentJs.includes('toriiShouldHide'), 'Torii and Pixin should be mutually exclusive');
  assert.ok(contentJs.includes("'Depixel Klein'"), 'companion UI should use Pixels Depixel Klein');
  assert.ok(!contentJs.includes('Press Start 2P'), 'companion UI should not use wide Press Start 2P');
  assert.ok(contentJs.includes('--px-font-body-family'), 'message body should use the companion font stack');
  assert.ok(contentJs.includes('SPRITE_PANEL_INSET') || contentJs.includes('panelLeft + 24'), 'sprite should align to the speech bubble left edge');
  assert.ok(contentJs.includes('pinCompanionToSide'), 'sprite should stay side-pinned');
  assert.ok(injectedJs.includes('cameraWidth'), 'cameraFrame should include Phaser camera width');
  assert.ok(injectedJs.includes('playerDisplayHeight'), 'cameraFrame should include live avatar height');
  assert.ok(contentJs.includes('offsetY: 100'), 'fallback sprite pin should sit above the cliff');
  assert.ok(contentJs.includes('tuckPanelToSide'), 'panel should tuck to the side edge');
  assert.ok(contentJs.includes('max-height: 188px'), 'messages area should stay compact');
  assert.ok(contentJs.includes('--px-font-ui: 12px'), 'UI tabs should use the 12px type scale');
  assert.ok(contentJs.includes('--px-font-body: 13px'), 'body text should use the 13px type scale');
  assert.ok(contentJs.includes('min-height: 28px'), 'header tabs should have 28px tap targets');
  assert.ok(contentJs.includes('HUD_TOP_SAFE'), 'panel positioning should leave room for the game HUD');
  assert.ok(contentJs.includes('data-persona="pixin"'));
  assert.ok(contentJs.includes('data-verbosity="quiet"'));
  assert.ok(contentJs.includes('id="px-send"'));
});

test('chat header is a compact Menu pop-out while chatting', () => {
  assert.ok(contentJs.includes('id="px-menu-btn"'));
  assert.ok(contentJs.includes('id="px-menu-popout"'));
  assert.ok(contentJs.includes('id="px-companion-name"'));
  assert.ok(contentJs.includes('☰ Menu'));
  assert.ok(contentJs.includes('wireCompanionMenu'));
  assert.ok(contentJs.includes('nextMenuState'));
  assert.ok(contentJs.includes('id="px-close-btn"'));
  assert.ok(contentJs.includes('data-persona="pixin"'));
  assert.ok(contentJs.includes('data-verbosity="quiet"'));
  assert.ok(contentJs.includes('id="px-storage-btn"'));
  assert.ok(contentJs.includes('id="px-taskboard-btn"'));
});

test('Taskboard drawer and Marketplace click-to-filter are present', () => {
  assert.ok(contentJs.includes('id="px-taskboard-btn"'));
  assert.ok(contentJs.includes('id="px-taskboard-drawer"'));
  assert.ok(contentJs.includes('filterMarketplace'));
  assert.ok(contentJs.includes('Open the Marketplace, then click the item again'));
  const marketJs = read('extension/market-filter.js');
  assert.ok(marketJs.includes('setReactInputValue'));
  assert.ok(marketJs.includes("new Ev('input'"));
  assert.ok(marketJs.includes('taskboardBuyNeed'));
});

test('storage window docks to the chat panel instead of screen center', () => {
  assert.ok(contentJs.includes('updateStorageDock'), 'storage should reposition with the chat panel');
  assert.ok(contentJs.includes('dockStorageRect'), 'storage dock helper should be used');
  assert.ok(!contentJs.includes('align-items: center; justify-content: center;\n        }\n        #px-storage-modal.px-modal-visible'),
    'storage modal should no longer be a centered fullscreen overlay');
  assert.ok(contentJs.includes('pointer-events: none'), 'storage overlay chrome should not block the game');
  const lookupJs = read('extension/storage-lookup.js');
  assert.ok(lookupJs.includes('beside-right'));
  assert.ok(lookupJs.includes('WIDE_DOCK_MIN_WIDTH'));
  assert.ok(manifest.content_scripts[0].js.includes('storage-lookup.js'));
  assert.ok(manifest.content_scripts[0].js.includes('companion-layout.js'));
  assert.ok(contentJs.includes('companionSpriteMetrics'));
  assert.ok(contentJs.includes('id="px-storage-back"'));
  assert.ok(contentJs.includes('rgba(255, 250, 242, 0.68)'), 'chat bubbles should be semi-transparent');
  assert.ok(contentJs.includes('backdrop-filter: blur(4px)'), 'chat chrome should blur the map underneath');
  assert.ok(contentJs.includes('#px-storage-content'), 'storage list container should exist');
  assert.ok(contentJs.includes('overscroll-behavior: contain'), 'storage list should contain wheel scrolling');
  assert.ok(contentJs.includes('companion-scroll.js') || read('extension/companion-scroll.js').includes('capture: true'), 'storage wheel events should be captured before the game canvas');
  assert.ok(contentJs.includes('flex: 1 1 0% !important'), 'storage list should be a bounded flex scroller');
  assert.ok(contentJs.includes('overflow-y: auto !important'), 'storage list should scroll vertically');
  assert.ok(contentJs.includes('id="px-chest-tooltip"') || contentJs.includes("chestTip.id = 'px-chest-tooltip'"), 'hover chest tooltip should be created');
  assert.ok(contentJs.includes('pointer-events: none'), 'chest tooltip and highlight layer must not block chest clicks');
  assert.ok(contentJs.includes('chestUnderPointer'), 'hover preview should hit-test chests');
  assert.ok(contentJs.includes('px-chest-tip-icon'), 'chest hover preview should show item icons');
  assert.ok(contentJs.includes('px-chest-tip-grid'), 'chest hover preview should be a 6-slot inventory grid');
  assert.ok(!contentJs.includes('title.textContent = preview.title'), 'chest hover preview should not show the raw entity type');
  assert.ok(!contentJs.includes("row.className = 'px-chest-tip-line'"), 'chest hover preview must not fall back to a written list');
  assert.ok(contentJs.includes("localStorage.getItem('pdcDebug')"), 'pdcDebug should turn on chest icon diagnostics');
  assert.ok(contentJs.includes('chestHighlightTargets'), 'highlight should draw every matching chest');
  assert.ok(injectedJs.includes('window.pdcDiag'), 'page console should expose pdcDiag()');
  assert.ok(contentJs.includes('pdcDiagRequest'), 'content script should answer pdcDiag()');
  assert.ok(contentJs.includes('Open this chest once to load its contents') || read('extension/storage-lookup.js').includes('Open this chest once to load its contents'), 'missing chest contents should show a reason');
  assert.ok(contentJs.includes('pdcRememberError'), 'preview and highlight failures should be recorded');
  assert.ok(contentJs.includes('JSON.stringify(detail)'), 'debug logs should print flat JSON strings');
  assert.ok(injectedJs.includes('mapEntity_id'), 'chest positions should follow the map entity id');
  assert.ok(injectedJs.includes('mergeResolvedChest') || injectedJs.includes('_mergeResolvedChest'), 'saved chest caches must not wipe live chest positions');
  assert.ok(contentJs.includes('repeat(6, 40px)'), 'chest hover grid should be 6 slots wide');
  assert.ok(contentJs.includes('</span> <span class=”px-st-section-count”>'), 'Storage header should separate the land name from the chest count');
  assert.ok(read('extension/storage-lookup.js').includes('chestCenterPos'), 'highlight and hover should use the chest sprite centre');
  assert.ok(injectedJs.includes('_isStorageContainer'), 'storage scan should use the game storage type, not chest names');
  assert.ok(contentJs.includes('_chestTipKey'), 'chest hover preview should not rebuild icons on every mouse move');
  assert.ok(contentJs.includes('setStorageHoverItem'), 'storage item hover should highlight matching chests');
  assert.ok(contentJs.includes('activeHighlightItemId'), 'hover highlight should restore a pinned lookup');
  assert.ok(contentJs.includes('_storageRenderSignature'), 'storage should not rebuild on every playerContext tick');
  assert.ok(contentJs.includes('restoreScrollTop'), 'storage rebuilds should restore scrollTop');
  assert.ok(injectedJs.includes("coordSpace: 'px'"), 'Phaser chest sprites should stay in pixel units');
  assert.ok(injectedJs.includes('mergeResolvedChest') || injectedJs.includes('_mergeResolvedChest'), 'saved chest caches must not wipe live chest positions');
  const marketJsExact = read('extension/market-filter.js');
  assert.ok(marketJsExact.includes('rowItemTitle(row) === needle'), 'Marketplace matching must be exact');
  assert.ok(!marketJsExact.includes('label.includes(needle)'), 'Marketplace matching must not use substring includes');
  assert.ok(contentJs.includes('id="px-tb-back"') || contentJs.includes("px-tb-back"));
});

test('clicking a storage item looks up and highlights matching chests', () => {
  assert.ok(contentJs.includes('toggleStorageItemLookup'));
  assert.ok(contentJs.includes('findChestsWithItem'));
  assert.ok(contentJs.includes('px-chest-highlight-layer'));
  assert.ok(contentJs.includes('px-chest-marker'));
  assert.ok(contentJs.includes('Clear highlight'));
  assert.ok(contentJs.includes('_storageHoverItemId'), 'storage hover highlight state should exist');
  assert.ok(contentJs.includes('restoreStorageHoverAfterRender'), 'storage re-renders should not leave a stuck hover highlight');
  assert.ok(contentJs.includes('orderStorageLocations'), 'storage should put the current land first');
  assert.ok(contentJs.includes("makeSection(\n          'Backpack'") || contentJs.includes("'Backpack'"), 'backpack section should still render');
  const browseFn = contentJs.slice(contentJs.indexOf('function _renderStorageBrowse'));
  assert.ok(browseFn.indexOf("'Backpack'") > browseFn.indexOf('orderedLocs'), 'backpack should render after land storage');
  assert.ok(read('extension/storage-lookup.js').includes('listChestItems'), 'chest lookup should read live Pixels slot shapes');
  assert.ok(injectedJs.includes('_readChestWorldPos'), 'injected.js should read chest world positions');
  assert.ok(injectedJs.includes('ctx.mapId'), 'player context should include the current map id');
});

test('root release zip is not required in git', () => {
  const gitignore = read('.gitignore');
  assert.ok(gitignore.includes('release/'), '.gitignore should ignore release/');
  assert.ok(!fs.existsSync(path.join(ROOT, 'pixels-dojo-companion.zip')) ||
    !require('child_process').execFileSync('git', ['ls-files', 'pixels-dojo-companion.zip'], { cwd: ROOT, encoding: 'utf8' }).trim(),
    'stale root zip should not be tracked');
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
