#!/usr/bin/env node
/**
 * Validate the Chrome extension and build a Web Store zip.
 *
 * Output: release/pixels-dojo-companion-v<version>.zip
 * The zip contains only the contents of extension/, with manifest.json at the root.
 *
 * Run: npm run pack:extension
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const MANIFEST_PATH = path.join(EXT_DIR, 'manifest.json');
const RELEASE_DIR = path.join(ROOT, 'release');

function fail(message) {
  console.error('pack-extension:', message);
  process.exit(1);
}

function readManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) fail('extension/manifest.json is missing');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch (err) {
    fail('extension/manifest.json is not valid JSON: ' + err.message);
  }
  return manifest;
}

function assertFile(relPath, label) {
  const abs = path.join(EXT_DIR, relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    fail((label || 'file') + ' missing: extension/' + relPath);
  }
}

function validateManifest(manifest) {
  if (manifest.manifest_version !== 3) {
    fail('manifest_version must be 3 (MV3), got ' + manifest.manifest_version);
  }
  for (const field of ['name', 'version', 'description']) {
    if (typeof manifest[field] !== 'string' || !manifest[field].trim()) {
      fail('manifest.' + field + ' is required');
    }
  }
  if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) {
    fail('manifest.version must be a dotted numeric version, got ' + manifest.version);
  }
  if (!manifest.icons || typeof manifest.icons !== 'object') {
    fail('manifest.icons is required');
  }
  for (const size of ['16', '48', '128']) {
    const iconPath = manifest.icons[size];
    if (typeof iconPath !== 'string' || !iconPath.trim()) {
      fail('manifest.icons[' + size + '] is required');
    }
    assertFile(iconPath, 'icon');
  }
  if (!Array.isArray(manifest.content_scripts) || manifest.content_scripts.length === 0) {
    fail('manifest.content_scripts is required');
  }
  for (const entry of manifest.content_scripts) {
    for (const jsFile of entry.js || []) assertFile(jsFile, 'content script');
  }
  const wars = manifest.web_accessible_resources;
  if (!Array.isArray(wars) || wars.length === 0) {
    fail('manifest.web_accessible_resources is required');
  }
  for (const group of wars) {
    if (!Array.isArray(group.resources) || group.resources.length === 0) {
      fail('web_accessible_resources.resources must be a non-empty array');
    }
    for (const resource of group.resources) assertFile(resource, 'web_accessible_resource');
  }
}

function syntaxCheck(relPath) {
  const abs = path.join(EXT_DIR, relPath);
  try {
    execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
  } catch (err) {
    const detail = (err.stderr && err.stderr.toString()) || err.message;
    fail('node --check failed for extension/' + relPath + '\n' + detail);
  }
}

function listExtensionFiles(dir, prefix) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === '.' || name === '..') continue;
    const abs = path.join(dir, name);
    const rel = prefix ? prefix + '/' + name : name;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) out.push(...listExtensionFiles(abs, rel));
    else if (stat.isFile()) out.push(rel);
  }
  return out;
}

function gitCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch (_) {
    return 'unknown';
  }
}

function buildZip(version) {
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  const zipName = 'pixels-dojo-companion-v' + version + '.zip';
  const zipPath = path.join(RELEASE_DIR, zipName);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  const files = listExtensionFiles(EXT_DIR, '');
  if (!files.includes('manifest.json')) fail('extension/manifest.json missing from pack list');

  const stage = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pdc-pack-'));
  const commit = gitCommit();
  try {
    for (const rel of files) {
      const src = path.join(EXT_DIR, rel);
      const dest = path.join(stage, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (rel === 'content.js' || rel === 'injected.js') {
        const text = fs.readFileSync(src, 'utf8').split('__PDC_COMMIT__').join(commit);
        fs.writeFileSync(dest, text);
      } else {
        fs.copyFileSync(src, dest);
      }
    }
    execFileSync('zip', ['-X', '-q', zipPath, ...files], { cwd: stage, stdio: 'pipe' });
  } catch (err) {
    fail('zip failed: ' + ((err.stderr && err.stderr.toString()) || err.message));
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
  return zipPath;
}

function inspectZip(zipPath) {
  let listing;
  try {
    listing = execFileSync('unzip', ['-Z', '-1', zipPath], { encoding: 'utf8' });
  } catch (err) {
    fail('could not inspect zip: ' + ((err.stderr && err.stderr.toString()) || err.message));
  }
  const entries = listing.split('\n').map(s => s.trim()).filter(Boolean);
  if (!entries.includes('manifest.json')) {
    fail('zip is missing manifest.json at the root');
  }
  const nested = entries.filter(e => e === 'extension' || e.startsWith('extension/'));
  if (nested.length > 0) {
    fail('zip must not nest files under extension/: ' + nested.join(', '));
  }
  return entries;
}

function main() {
  const manifest = readManifest();
  validateManifest(manifest);
  syntaxCheck('content.js');
  syntaxCheck('injected.js');
  syntaxCheck('coexist-hooks.js');
  syntaxCheck('market-filter.js');
  syntaxCheck('storage-lookup.js');
  syntaxCheck('companion-layout.js');
  syntaxCheck('companion-scroll.js');

  const zipPath = buildZip(manifest.version);
  const entries = inspectZip(zipPath);
  const topLevel = [...new Set(entries.map(e => e.split('/')[0]))].sort();

  console.log('pack-extension: manifest OK (MV3, version ' + manifest.version + ')');
  console.log('pack-extension: node --check passed for content.js, injected.js, coexist-hooks.js, market-filter.js, storage-lookup.js, companion-layout.js, companion-scroll.js');
  console.log('pack-extension: wrote ' + path.relative(ROOT, zipPath));
  console.log('pack-extension: zip root entries: ' + topLevel.join(', '));
  console.log('pack-extension: manifest.json is at the zip root');
}

main();
