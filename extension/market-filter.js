// market-filter.js — Taskboard → Marketplace helpers.
// Page-context + CommonJS so content/injected code and Node tests share logic.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionMarket = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function nativeValueSetter(el) {
    if (!el) return null;
    const win = (el.ownerDocument && el.ownerDocument.defaultView)
      || (typeof window !== 'undefined' ? window : null);
    const TextArea = (win && win.HTMLTextAreaElement)
      || (typeof HTMLTextAreaElement !== 'undefined' ? HTMLTextAreaElement : null);
    const Input = (win && win.HTMLInputElement)
      || (typeof HTMLInputElement !== 'undefined' ? HTMLInputElement : null);
    let proto = null;
    try {
      if (TextArea && el instanceof TextArea) proto = TextArea.prototype;
      else if (Input) proto = Input.prototype;
    } catch (_) {}
    if (!proto) return null;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    return desc && typeof desc.set === 'function' ? desc.set : null;
  }

  /** Set a React-controlled input so onChange/onInput actually fire. */
  function setReactInputValue(el, value) {
    if (!el) return false;
    const str = value == null ? '' : String(value);
    const setter = nativeValueSetter(el);
    try {
      if (setter) setter.call(el, str);
      else el.value = str;
    } catch (_) {
      try { el.value = str; } catch (__) { return false; }
    }
    const Ev = (el.ownerDocument && el.ownerDocument.defaultView && el.ownerDocument.defaultView.Event)
      || (typeof Event !== 'undefined' ? Event : null);
    const KeyEv = (el.ownerDocument && el.ownerDocument.defaultView && el.ownerDocument.defaultView.KeyboardEvent)
      || (typeof KeyboardEvent !== 'undefined' ? KeyboardEvent : null);
    try { if (Ev) el.dispatchEvent(new Ev('input', { bubbles: true })); } catch (_) {}
    try { if (Ev) el.dispatchEvent(new Ev('change', { bubbles: true })); } catch (_) {}
    try {
      if (KeyEv) el.dispatchEvent(new KeyEv('keyup', { bubbles: true, key: 'Unidentified' }));
    } catch (_) {}
    return true;
  }

  function textOf(el) {
    return (el && (el.textContent || el.innerText) || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el) return false;
    if (el.disabled) return false;
    const view = el.ownerDocument && el.ownerDocument.defaultView;
    const style = view && typeof view.getComputedStyle === 'function'
      ? view.getComputedStyle(el)
      : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    return true;
  }

  function findMarketplaceRoot(doc) {
    if (!doc || !doc.querySelectorAll) return null;
    const headings = [...doc.querySelectorAll('h1,h2,[class*="title"],[class*="Title"]')];
    for (const h of headings) {
      if (/^marketplace$/i.test(textOf(h)) || /marketplace/i.test(textOf(h))) {
        let root = h.parentElement;
        for (let i = 0; i < 6 && root; i++, root = root.parentElement) {
          if (root.querySelector && root.querySelector('input')) return root;
        }
        return h.parentElement || h;
      }
    }
    const byClass = doc.querySelector('[class*="Marketplace"],[class*="marketplace"]');
    if (byClass) return byClass;
    return null;
  }

  function findMarketplaceSearchInput(doc) {
    const root = findMarketplaceRoot(doc) || doc;
    if (!root || !root.querySelectorAll) return null;
    const inputs = [...root.querySelectorAll('input')].filter((el) => {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'number' || type === 'checkbox' || type === 'radio' || type === 'hidden') return false;
      return isVisible(el);
    });
    const classHit = inputs.find((el) => /filter|search/i.test(el.className || '') || /filter|search/i.test(el.placeholder || ''));
    if (classHit) return classHit;
    // Buy screen: a single text filter sits above the item grid.
    if (inputs.length === 1) return inputs[0];
    return inputs[0] || null;
  }

  function findQuantityInputs(doc) {
    const root = findMarketplaceRoot(doc) || doc;
    if (!root || !root.querySelectorAll) return [];
    return [...root.querySelectorAll('input[type="number"]')].filter(isVisible);
  }

  /**
   * Normalize a Marketplace title or Taskboard item name for exact comparison.
   * Trims, collapses whitespace, lowercases, and strips trailing counts/prices
   * and a trailing "View Listings" label. Does not do substring matching.
   */
  function normalizeItemName(raw) {
    let s = String(raw || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/\s*view listings\s*$/i, '');
    s = s.replace(/\s*[×x]\s*\d+(?:[.,]\d+)?\s*$/i, '');
    s = s.replace(/\s*\$\s*\d+(?:[.,]\d+)?\s*$/i, '');
    s = s.replace(/\s+\d+(?:[.,]\d+)?\s*(?:px|pixel|coins?)?\s*$/i, '');
    return s.replace(/\s+/g, ' ').trim();
  }

  function rowItemTitle(row) {
    if (!row) return '';
    const nameEl = row.querySelector && row.querySelector('[class*="itemName"],[class*="ItemName"],[class*="name"]');
    if (nameEl) return normalizeItemName(textOf(nameEl));
    return normalizeItemName(textOf(row));
  }

  function findItemRow(doc, itemName) {
    const root = findMarketplaceRoot(doc) || doc;
    if (!root || !itemName) return null;
    const needle = normalizeItemName(itemName);
    if (!needle) return null;
    const rows = [...root.querySelectorAll('[class*="item"],[class*="Item"]')];
    for (const row of rows) {
      // Exact title equality only. "tato scramble" must never match "hotato scramble".
      if (rowItemTitle(row) === needle) return row;
    }
    return null;
  }

  function clickViewListings(row) {
    if (!row) return false;
    const buttons = [...row.querySelectorAll('button,[role="button"]')];
    const btn = buttons.find((b) => /view listings|listings|buy/i.test(textOf(b))) || buttons[buttons.length - 1];
    if (!btn) return false;
    try { btn.click(); return true; } catch (_) { return false; }
  }

  function clickAutomaticBuy(doc) {
    const root = findMarketplaceRoot(doc) || doc;
    if (!root) return false;
    const buttons = [...root.querySelectorAll('button,[role="button"]')];
    const btn = buttons.find((b) => /automatic buy/i.test(textOf(b)));
    if (!btn) return false;
    try { btn.click(); return true; } catch (_) { return false; }
  }

  function fillQuantity(doc, quantity) {
    const qty = Math.max(0, Math.floor(Number(quantity) || 0));
    if (!qty) return false;
    const inputs = findQuantityInputs(doc);
    if (inputs.length === 0) return false;
    // Prefer the amount field (first number input). Automatic Buy also has a max-price field.
    const amount = inputs[0];
    let target = qty;
    const maxAttr = amount.getAttribute && amount.getAttribute('max');
    if (maxAttr != null && maxAttr !== '') {
      const max = Number(maxAttr);
      if (Number.isFinite(max) && max > 0) target = Math.min(target, max);
    }
    return setReactInputValue(amount, target);
  }

  function marketplaceIsOpen(doc) {
    return !!(findMarketplaceSearchInput(doc) || findMarketplaceRoot(doc));
  }

  /**
   * Filter the open Marketplace for itemName and, when a buy-quantity field
   * is visible, pre-fill it. Never clicks the final Buy confirm.
   *
   * Returns { ok, reason, filledSearch, openedListings, filledQuantity }.
   */
  function filterMarketplaceForItem(doc, itemName, quantity) {
    const result = {
      ok: false,
      reason: '',
      filledSearch: false,
      openedListings: false,
      filledQuantity: false,
    };
    if (!doc) {
      result.reason = 'no-document';
      return result;
    }
    if (!marketplaceIsOpen(doc)) {
      result.reason = 'marketplace-closed';
      return result;
    }
    const search = findMarketplaceSearchInput(doc);
    if (search) {
      result.filledSearch = setReactInputValue(search, itemName || '');
    }
    const row = findItemRow(doc, itemName);
    if (row) result.openedListings = clickViewListings(row);
    // No exact row yet: leave the search filled so the player can pick manually.
    // Never click a partial/substring match.
    if (!result.openedListings && !row) result.reason = result.filledSearch ? 'exact-match-pending' : 'item-not-found';
    if (!result.openedListings && row) clickAutomaticBuy(doc);
    result.filledQuantity = fillQuantity(doc, quantity);
    result.ok = result.filledSearch || result.filledQuantity || result.openedListings;
    if (!result.ok && !result.reason) result.reason = 'inputs-not-found';
    return result;
  }

  function countOwned(itemId, itemName, ctx) {
    let have = 0;
    const inv = (ctx && ctx.inventory) || {};
    if (itemId && inv[itemId] != null) have += Number(inv[itemId]) || 0;
    const chests = (ctx && ctx.storageChests) || {};
    Object.keys(chests).forEach((mid) => {
      const items = (chests[mid] && chests[mid].items) || [];
      items.forEach((it) => {
        const id = it && (it.itemId || it.id);
        if (itemId && id && String(id) === String(itemId)) have += Number(it.qty ?? it.quantity) || 0;
      });
    });
    return have;
  }

  function taskboardBuyNeed(order, ctx) {
    const need = Number(order && (order.quantityNeeded ?? order.quantity)) || 0;
    const have = countOwned(order && order.itemId, order && order.itemName, ctx || {});
    return {
      itemName: (order && order.itemName) || '',
      itemId: (order && order.itemId) || null,
      need,
      have,
      buy: Math.max(0, need - have),
    };
  }

  return {
    setReactInputValue,
    findMarketplaceRoot,
    findMarketplaceSearchInput,
    findQuantityInputs,
    normalizeItemName,
    findItemRow,
    fillQuantity,
    marketplaceIsOpen,
    filterMarketplaceForItem,
    countOwned,
    taskboardBuyNeed,
  };
});

// Page-context bridge: the isolated content script asks us to drive the
// Marketplace DOM (React-controlled inputs live in the page world).
(function attachMarketFilterBridge() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__pxCompanionMarketBridge) return;
  window.__pxCompanionMarketBridge = true;
  window.addEventListener('message', function (event) {
    try {
      if (event.source !== window) return;
      if (!event.data || event.data.source !== 'pixels-companion-ui') return;
      if (event.data.category !== 'filterMarketplace') return;
      const api = window.PxCompanionMarket;
      if (!api) return;
      const payload = event.data.data || {};
      const itemName = payload.itemName || '';
      const quantity = payload.quantity || 0;

      function run() {
        return api.filterMarketplaceForItem(document, itemName, quantity);
      }

      let result = run();
      const finish = function (finalResult) {
        window.postMessage({
          source: 'pixels-companion-market',
          category: 'filterMarketplaceResult',
          data: finalResult,
        }, '*');
      };

      if (result.reason === 'marketplace-closed') {
        finish(result);
        return;
      }

      // Search results can lag the filter input. Retry briefly for an exact
      // title match only; never fall back to a substring click.
      let tries = 0;
      const retry = function () {
        tries += 1;
        const again = run();
        if (again.openedListings || tries >= 5) {
          if (!again.filledQuantity && again.openedListings) {
            setTimeout(function () { finish(run()); }, 280);
          } else {
            finish(again);
          }
          return;
        }
        setTimeout(retry, 220);
      };
      setTimeout(retry, 220);
    } catch (err) {
      window.postMessage({
        source: 'pixels-companion-market',
        category: 'filterMarketplaceResult',
        data: { ok: false, reason: String(err && err.message || err) },
      }, '*');
    }
  });
})();
