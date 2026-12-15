"use strict";
/* exported Settings */

// The on/off setting, kept in chrome.storage.sync. A copy in the page's
// localStorage can be read at once, so the first paint already matches it.
const Settings = (() => {
  const CACHE_KEY = "unwrap-for-github:enabled";
  let enabled = readCache() !== "0";
  let ready = false;
  let onChange = () => {};

  function readCache() {
    try {
      return localStorage.getItem(CACHE_KEY);
    } catch {
      return null;
    }
  }

  function writeCache(on) {
    try {
      localStorage.setItem(CACHE_KEY, on ? "1" : "0");
    } catch {
      // Storage blocked: only the first paint can be wrong.
    }
  }

  function change(on) {
    enabled = on;
    writeCache(on);
    onChange(on);
  }

  // Calls apply(on) once the stored setting is read and the page is parsed, then
  // every time the setting changes, in this tab or another.
  function start(apply) {
    onChange = apply;
    let latest; // the newest value, while the page is still loading
    const go = () => {
      ready = true;
      change(latest);
    };
    chrome.storage.sync.get({ enabled: true }, (stored) => {
      latest ??= stored.enabled;
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go, { once: true });
      else go();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" || !changes.enabled) return;
      const on = changes.enabled.newValue ?? true; // removed: back to the default
      if (!ready) latest = on;
      else if (on !== enabled) change(on);
    });
  }

  function set(on) {
    if (on === enabled) return;
    change(on);
    // Scripts left in open tabs after the extension is updated lose chrome.*: such
    // a tab keeps the change until it is reloaded.
    if (chrome.runtime?.id) chrome.storage.sync.set({ enabled: on });
  }

  return {
    get enabled() {
      return enabled;
    },
    // On, and the page is ready to be worked on.
    get active() {
      return enabled && ready;
    },
    start,
    set,
  };
})();
