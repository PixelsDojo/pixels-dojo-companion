// coexist-hooks.js — page-context helpers so Pixels Dojo Companion can run
// alongside PGA, Voxels, Enomis Money, and other extensions that also wrap
// fetch / XHR / WebSocket / Phaser.
//
// Loaded as a page script before injected.js. Also CommonJS-exported for tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PxCompanionCoexist = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HOOK_FLAG = '__pxCompanionHook';

  function isHooked(fn) {
    return typeof fn === 'function' && fn[HOOK_FLAG] === true;
  }

  function markHook(fn, prev) {
    try { fn[HOOK_FLAG] = true; } catch (_) {}
    try { fn.__pxCompanionPrev = prev; } catch (_) {}
    return fn;
  }

  function copyFnProps(from, to) {
    if (!from || !to) return;
    try {
      Object.getOwnPropertyNames(from).forEach((key) => {
        if (key === 'length' || key === 'name' || key === 'arguments' ||
            key === 'caller' || key === 'prototype' || key === HOOK_FLAG ||
            key === '__pxCompanionPrev') return;
        try { to[key] = from[key]; } catch (_) {}
      });
    } catch (_) {}
  }

  function readAuthHeader(headers) {
    if (!headers) return null;
    try {
      if (typeof headers.get === 'function') {
        return headers.get('Authorization') ?? headers.get('authorization') ?? null;
      }
      return headers.Authorization ?? headers.authorization ?? null;
    } catch (_) {
      return null;
    }
  }

  function urlFromFetchArgs(resource) {
    try {
      if (typeof resource === 'string') return resource;
      if (resource && typeof resource.url === 'string') return resource.url;
      return String(resource || '');
    } catch (_) {
      return '';
    }
  }

  /**
   * Install chaining wrappers around fetch and XHR.
   * Safe to call repeatedly: if another extension replaced our wrapper, we
   * wrap THEIR current function so both stay in the chain.
   *
   * Does not replace window.WebSocket or MessageEvent.prototype.data.
   * Those APIs are left untouched so Voxels/PGA hooks keep working.
   */
  function installNetworkHooks(win, callbacks) {
    const cbs = callbacks || {};
    if (!win) return { fetch: false, xhr: false };

    let fetchInstalled = false;
    let xhrInstalled = false;

    try {
      const currentFetch = win.fetch;
      if (typeof currentFetch === 'function' && !isHooked(currentFetch)) {
        const prevFetch = currentFetch;
        const wrappedFetch = function (resource, options) {
          const url = urlFromFetchArgs(resource);
          try { if (cbs.onUrl) cbs.onUrl(url); } catch (_) {}
          try {
            const auth = readAuthHeader(options && options.headers)
              || (resource && readAuthHeader(resource.headers));
            if (auth && cbs.onAuth) cbs.onAuth(auth, url);
          } catch (err) {
            if (cbs.onError) cbs.onError('fetch-wrapper', err);
          }
          return prevFetch.apply(this, arguments);
        };
        copyFnProps(prevFetch, wrappedFetch);
        markHook(wrappedFetch, prevFetch);
        win.fetch = wrappedFetch;
        fetchInstalled = true;
      } else if (isHooked(currentFetch)) {
        fetchInstalled = true;
      }
    } catch (err) {
      if (cbs.onError) cbs.onError('fetch-install', err);
    }

    try {
      const XHR = win.XMLHttpRequest;
      if (XHR && XHR.prototype) {
        wrapXhrMethod(XHR.prototype, 'open', function (prevOpen) {
          return function (method, url) {
            try { this._companionUrl = url; } catch (_) {}
            try { if (cbs.onUrl) cbs.onUrl(url); } catch (_) {}
            return prevOpen.apply(this, arguments);
          };
        });
        wrapXhrMethod(XHR.prototype, 'setRequestHeader', function (prevSet) {
          return function (name, value) {
            try {
              if (name && String(name).toLowerCase() === 'authorization' && cbs.onAuth) {
                cbs.onAuth(value, this._companionUrl || '(XHR unknown url)');
              }
            } catch (err) {
              if (cbs.onError) cbs.onError('xhr-header', err);
            }
            return prevSet.apply(this, arguments);
          };
        });
        wrapXhrMethod(XHR.prototype, 'send', function (prevSend) {
          return function () {
            try {
              if (cbs.onXhrSend) cbs.onXhrSend(this, arguments[0]);
            } catch (err) {
              if (cbs.onError) cbs.onError('xhr-send', err);
            }
            return prevSend.apply(this, arguments);
          };
        });
        xhrInstalled = isHooked(XHR.prototype.open)
          && isHooked(XHR.prototype.setRequestHeader)
          && isHooked(XHR.prototype.send);
      }
    } catch (err) {
      if (cbs.onError) cbs.onError('xhr-install', err);
    }

    return { fetch: fetchInstalled, xhr: xhrInstalled };
  }

  function wrapXhrMethod(proto, name, factory) {
    const current = proto[name];
    if (typeof current !== 'function') return;
    if (isHooked(current)) return;
    const wrapped = factory(current);
    markHook(wrapped, current);
    proto[name] = wrapped;
  }

  /** Fetch that skips only OUR wrapper, still calling whoever we chained. */
  function getBypassFetch(win) {
    const current = win && win.fetch;
    if (isHooked(current) && typeof current.__pxCompanionPrev === 'function') {
      return current.__pxCompanionPrev.bind(win);
    }
    if (typeof current === 'function') return current.bind(win);
    return function () { return Promise.reject(new Error('fetch unavailable')); };
  }

  function startHookWatch(win, callbacks, intervalMs) {
    const ms = intervalMs || 1000;
    const id = setInterval(function () {
      try { installNetworkHooks(win, callbacks); } catch (_) {}
    }, ms);
    return id;
  }

  /**
   * Find the live gameplay scene. Other extensions sometimes insert extra
   * Phaser scenes, so scenes[1] is not always the world scene.
   */
  function findGameplayScene(game) {
    const scenes = game && game.scene && game.scene.scenes;
    if (!scenes) return null;
    const list = Array.isArray(scenes) ? scenes : Object.keys(scenes).map((k) => scenes[k]);
    for (let i = 0; i < list.length; i++) {
      const scene = list[i];
      if (scene && scene.stateManager && scene.stateManager.selfPlayer) return scene;
    }
    if (Array.isArray(scenes) && scenes[1]) return scenes[1];
    return list[0] || null;
  }

  /**
   * Wrap room.send without dropping another extension's wrapper.
   * Returns the previous send so callers can detect later overwrites.
   */
  function wrapRoomSendChained(room, wrapperFactory) {
    if (!room || typeof room.send !== 'function') return null;
    if (roomSendIsOurs(room)) return room.send.__pxCompanionPrev || null;
    const prev = room.send;
    const wrapped = wrapperFactory(prev);
    markHook(wrapped, prev);
    try { wrapped.__pxCompanionRoomSend = true; } catch (_) {}
    room.send = wrapped;
    return prev;
  }

  function markRoomSendOurs(room) {
    if (!room || typeof room.send !== 'function') return;
    try { room.send.__pxCompanionHook = true; } catch (_) {}
    try { room.send.__pxCompanionRoomSend = true; } catch (_) {}
  }

  function roomSendIsOurs(room) {
    if (!room || typeof room.send !== 'function') return false;
    let fn = room.send;
    for (let i = 0; i < 8 && typeof fn === 'function'; i++) {
      if (fn.__pxCompanionRoomSend) return true;
      fn = fn.__pxCompanionPrev;
    }
    return false;
  }

  function roomSendNeedsRewrap(room) {
    if (!room || typeof room.send !== 'function') return false;
    return !roomSendIsOurs(room);
  }

  return {
    HOOK_FLAG,
    isHooked,
    installNetworkHooks,
    getBypassFetch,
    startHookWatch,
    findGameplayScene,
    wrapRoomSendChained,
    markRoomSendOurs,
    roomSendNeedsRewrap,
  };
});
