"use strict";

// The toolbar button switches the extension on or off in every GitHub tab, and
// shows "off" while lines wrap. The diff settings menu switches the same setting.

async function readEnabled() {
  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  return enabled;
}

function showState(enabled) {
  chrome.action.setBadgeText({ text: enabled ? "" : "off" });
  chrome.action.setBadgeBackgroundColor({ color: "#6e7781" });
  chrome.action.setTitle({ title: `Unwrap for GitHub: ${enabled ? "on" : "off"} (click to switch)` });
}

async function toggle() {
  await chrome.storage.sync.set({ enabled: !(await readEnabled()) });
}

chrome.action.onClicked.addListener(toggle);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.enabled) showState(changes.enabled.newValue ?? true);
});

// Whenever the worker starts, and when Chrome starts (which does not start it by itself).
chrome.runtime.onStartup.addListener(() => readEnabled().then(showState));
readEnabled().then(showState);
