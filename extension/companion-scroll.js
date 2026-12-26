// companion-scroll.js — keep companion drawers scrollable on play.pixels.xyz.
// Pixels/Phaser listens for wheel on window/document and calls preventDefault
// to zoom the camera. A bubble-phase stopPropagation runs too late, so this
// guard registers in capture phase at document_start, before the game loads.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionScroll = api;
  if (typeof window !== 'undefined' && window.addEventListener && !window.__pxCompanionWheelGuard) {
    api.installCompanionWheelGuard(window);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCROLL_ROOT_SELECTORS = [
    '#px-storage-modal-box',
    '#px-taskboard-drawer',
    '#px-companion-panel',
    '#px-notebook-modal',
  ];

  function normalizeWheelDelta(event, scroller) {
    let dy = Number(event && event.deltaY) || 0;
    const mode = event && event.deltaMode;
    if (mode === 1) dy *= 16;
    else if (mode === 2) dy *= (scroller && scroller.clientHeight) || 1;
    return dy;
  }

  function closestMatch(target, selector) {
    if (!target || typeof target.closest !== 'function') return null;
    try { return target.closest(selector); } catch (_) { return null; }
  }

  function companionScrollRoot(target) {
    for (let i = 0; i < SCROLL_ROOT_SELECTORS.length; i++) {
      const hit = closestMatch(target, SCROLL_ROOT_SELECTORS[i]);
      if (hit) return hit;
    }
    return null;
  }

  function isScrollable(el) {
    return !!(el && el.scrollHeight > el.clientHeight + 1);
  }

  function findScroller(root, target) {
    if (!root) return null;
    if (root.id === 'px-storage-modal-box') {
      const lookup = root.querySelector ? root.querySelector('#px-storage-lookup') : null;
      if (lookup && target && lookup.contains && lookup.contains(target) && isScrollable(lookup)) {
        return lookup;
      }
      const content = root.querySelector ? root.querySelector('#px-storage-content') : null;
      if (content) return content;
    }
    if (root.id === 'px-companion-panel') {
      const messages = root.querySelector ? root.querySelector('#px-messages') : null;
      if (messages && isScrollable(messages)) return messages;
    }
    let el = target;
    while (el) {
      if (isScrollable(el)) return el;
      if (el === root) break;
      el = el.parentElement;
    }
    return isScrollable(root) ? root : null;
  }

  function applyScroll(scroller, dy) {
    if (!scroller || !dy) return 0;
    const max = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
    const next = Math.max(0, Math.min(max, (scroller.scrollTop || 0) + dy));
    scroller.scrollTop = next;
    return next;
  }

  /**
   * Capture-phase wheel handler. Returns true when the event belonged to a
   * companion scroller and was kept away from the game.
   */
  function handleCompanionWheel(event) {
    if (!event) return false;
    const root = companionScrollRoot(event.target);
    if (!root) return false;
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
    const scroller = findScroller(root, event.target);
    const dy = normalizeWheelDelta(event, scroller);
    if (event.cancelable !== false && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (scroller) applyScroll(scroller, dy);
    return true;
  }

  function installCompanionWheelGuard(win) {
    if (!win || typeof win.addEventListener !== 'function') return false;
    if (win.__pxCompanionWheelGuard) return true;
    win.__pxCompanionWheelGuard = true;
    win.addEventListener('wheel', handleCompanionWheel, { capture: true, passive: false });
    return true;
  }

  return {
    SCROLL_ROOT_SELECTORS,
    normalizeWheelDelta,
    companionScrollRoot,
    findScroller,
    applyScroll,
    handleCompanionWheel,
    installCompanionWheelGuard,
  };
});
