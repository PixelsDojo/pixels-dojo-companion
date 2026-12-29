#!/usr/bin/env node
/**
 * Taskboard copy + Marketplace filter helpers.
 *
 * Run: node tests/market-filter.test.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const market = require(path.join(__dirname, '..', 'extension', 'market-filter.js'));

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

function matches(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  return sel.split(',').map(s => s.trim()).some((part) => {
    if (part === 'input') return el.tag === 'input';
    if (part === 'input[type="number"]') return el.tag === 'input' && el.attrs.type === 'number';
    if (part === 'button') return el.tag === 'button';
    if (part === '[role="button"]') return el.attrs.role === 'button';
    if (part === 'h1' || part === 'h2') return el.tag === part;
    const classWild = part.match(/^\[class\*="([^"]+)"\]$/);
    if (classWild) return String(el.className || '').includes(classWild[1]);
    const attrWild = part.match(/^\[([^\]]+)\]$/);
    if (attrWild) return el.attrs[attrWild[1]] != null;
    return false;
  });
}

function walk(el, out) {
  if (!el) return;
  out.push(el);
  (el.children || []).forEach(child => walk(child, out));
}

class FakeEl {
  constructor(tag, attrs, text) {
    this.nodeType = 1;
    this.tag = tag;
    this.attrs = Object.assign({}, attrs || {});
    this.className = this.attrs.class || '';
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this._text = text || '';
    this.value = this.attrs.value || '';
    this.disabled = false;
    this.placeholder = this.attrs.placeholder || '';
    this.events = [];
    this.clicked = 0;
  }
  get textContent() {
    if (this._text) return this._text;
    return this.children.map(c => c.textContent).join(' ');
  }
  appendChild(child) {
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }
  getAttribute(name) { return this.attrs[name] != null ? String(this.attrs[name]) : null; }
  querySelectorAll(sel) {
    const out = [];
    this.children.forEach((child) => {
      walk(child, out);
    });
    return out.filter(el => matches(el, sel));
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  dispatchEvent(evt) {
    this.events.push(evt && evt.type);
    return true;
  }
  click() { this.clicked++; }
}

function makeDoc() {
  const doc = {
    defaultView: {
      getComputedStyle() { return { display: 'block', visibility: 'visible' }; },
      Event: function (type) { this.type = type; },
      KeyboardEvent: function (type) { this.type = type; },
    },
    create() {
      const root = new FakeEl('div', { class: 'Marketplace_container' });
      root.ownerDocument = doc;
      const title = new FakeEl('h1', {}, 'Marketplace');
      const search = new FakeEl('input', { class: 'Marketplace_filter', type: 'text', placeholder: 'Filter' });
      const item = new FakeEl('div', { class: 'Marketplace_item' });
      const name = new FakeEl('div', { class: 'itemName' }, 'Popberry');
      const view = new FakeEl('button', {}, 'View Listings');
      item.appendChild(name);
      item.appendChild(view);
      const qty = new FakeEl('input', { type: 'number', max: '99' });
      root.appendChild(title);
      root.appendChild(search);
      root.appendChild(item);
      root.appendChild(qty);
      const assignDoc = (el) => {
        el.ownerDocument = doc;
        el.children.forEach(assignDoc);
      };
      assignDoc(root);
      doc._root = root;
      doc._search = search;
      doc._qty = qty;
      doc._view = view;
      doc._item = item;
      return doc;
    },
    querySelectorAll(sel) {
      return this._root.querySelectorAll(sel).concat(matches(this._root, sel) ? [this._root] : []);
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  };
  return doc;
}

test('taskboardBuyNeed subtracts backpack and storage counts', () => {
  const order = { itemName: 'Popberry', itemId: 'itm_popberry', quantityNeeded: 20 };
  const ctx = {
    inventory: { itm_popberry: 5 },
    storageChests: {
      chest1: { items: [{ itemId: 'itm_popberry', qty: 7 }] },
    },
  };
  const info = market.taskboardBuyNeed(order, ctx);
  assert.strictEqual(info.need, 20);
  assert.strictEqual(info.have, 12);
  assert.strictEqual(info.buy, 8);
});

test('marketplace closed returns a graceful reason', () => {
  const emptyDoc = {
    querySelectorAll() { return []; },
    querySelector() { return null; },
  };
  const result = market.filterMarketplaceForItem(emptyDoc, 'Popberry', 8);
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'marketplace-closed');
});

test('fills Marketplace search and buy quantity with React-style events', () => {
  const doc = makeDoc();
  doc.create();
  const result = market.filterMarketplaceForItem(doc, 'Popberry', 8);
  assert.strictEqual(doc._search.value, 'Popberry');
  assert.ok(doc._search.events.includes('input'), 'search should dispatch input');
  assert.ok(doc._search.events.includes('change'), 'search should dispatch change');
  assert.strictEqual(doc._view.clicked, 1, 'should open View Listings for the matching item');
  assert.strictEqual(doc._qty.value, '8');
  assert.ok(doc._qty.events.includes('input'), 'quantity should dispatch input');
  assert.strictEqual(result.filledSearch, true);
  assert.strictEqual(result.filledQuantity, true);
  assert.strictEqual(result.ok, true);
});

test('clamps buy quantity to the input max', () => {
  const doc = makeDoc();
  doc.create();
  market.filterMarketplaceForItem(doc, 'Popberry', 250);
  assert.strictEqual(doc._qty.value, '99');
});

function addMarketItem(doc, name) {
  const item = new FakeEl('div', { class: 'Marketplace_item' });
  const label = new FakeEl('div', { class: 'itemName' }, name);
  const view = new FakeEl('button', {}, 'View Listings');
  item.appendChild(label);
  item.appendChild(view);
  item.ownerDocument = doc;
  label.ownerDocument = doc;
  view.ownerDocument = doc;
  doc._root.appendChild(item);
  return { item, view };
}

test('Tato Scramble selects Tato Scramble and never Hotato Scramble', () => {
  const doc = makeDoc();
  doc.create();
  // Remove the default Popberry row so only the two scramble rows remain.
  doc._root.children = doc._root.children.filter((child) => child !== doc._view.parentElement);
  const hotato = addMarketItem(doc, 'Hotato Scramble');
  const tato = addMarketItem(doc, 'Tato Scramble');
  assert.strictEqual(market.normalizeItemName('  Tato   Scramble  '), 'tato scramble');
  const row = market.findItemRow(doc, 'Tato Scramble');
  assert.ok(row, 'exact Tato Scramble row should be found');
  assert.strictEqual(row, tato.item);
  assert.notStrictEqual(row, hotato.item);
  const result = market.filterMarketplaceForItem(doc, 'Tato Scramble', 3);
  assert.strictEqual(hotato.view.clicked, 0, 'must never click Hotato Scramble');
  assert.strictEqual(tato.view.clicked, 1, 'must click Tato Scramble');
  assert.strictEqual(result.openedListings, true);
  assert.strictEqual(doc._search.value, 'Tato Scramble');
});

test('substring-only Marketplace rows are left unclicked', () => {
  const doc = makeDoc();
  doc.create();
  doc._root.children = doc._root.children.filter((child) => child !== doc._view.parentElement);
  const hotato = addMarketItem(doc, 'Hotato Scramble');
  const result = market.filterMarketplaceForItem(doc, 'Tato Scramble', 2);
  assert.strictEqual(market.findItemRow(doc, 'Tato Scramble'), null);
  assert.strictEqual(hotato.view.clicked, 0);
  assert.strictEqual(result.openedListings, false);
  assert.strictEqual(doc._search.value, 'Tato Scramble');
  assert.strictEqual(result.reason, 'exact-match-pending');
});

console.log('\n' + (passed + failed) + ' tests: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
