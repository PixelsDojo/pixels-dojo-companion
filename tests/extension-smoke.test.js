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

test('root release zip is not required in git', () => {
  const gitignore = read('.gitignore');
  assert.ok(gitignore.includes('release/'), '.gitignore should ignore release/');
  assert.ok(!fs.existsSync(path.join(ROOT, 'pixels-dojo-companion.zip')) ||
    !require('child_process').execFileSync('git', ['ls-files', 'pixels-dojo-companion.zip'], { cwd: ROOT, encoding: 'utf8' }).trim(),
    'stale root zip should not be tracked');
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
