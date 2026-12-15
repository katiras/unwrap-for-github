"use strict";
/* exported Menu */
/* global Settings */

// "Wrap lines" in GitHub's diff settings menu (the gear). The menu is recognised
// by the telemetry attributes on GitHub's own items, not by their text. The item
// is a copy of GitHub's last checkbox item there ("Compact line height"),
// relabelled, so it looks and behaves like the others: its checkmark follows
// aria-checked, arrow keys reach it, and choosing it closes the menu the way
// theirs do. Checked means lines wrap, so the extension is off.
const Menu = (() => {
  const DIFF_SETTINGS = '[data-telemetry-action*="diff_settings"]';
  const OUR_ITEM = "[data-unwrap-item]";

  function addItem(menu) {
    if (menu.querySelector(OUR_ITEM)) return;
    const template = [...menu.querySelectorAll('[role="menuitemcheckbox"]')].pop();
    const item = template?.cloneNode(true);
    const label =
      item && (item.querySelector('[data-component="ActionList.Item.Label"]') || item.querySelector('[id$="--label"]'));
    if (!label) return;
    item.dataset.unwrapItem = "";
    item.id = "unwrap-menu-item";
    item.removeAttribute("data-telemetry-action");
    item.removeAttribute("aria-keyshortcuts");
    label.id = "unwrap-menu-item--label";
    label.textContent = "Wrap lines";
    item.setAttribute("aria-labelledby", label.id);
    item.setAttribute("aria-checked", String(!Settings.enabled));
    const choose = (e) => {
      e.preventDefault();
      e.stopPropagation();
      Settings.set(!Settings.enabled);
      close(menu);
    };
    item.addEventListener("click", choose);
    item.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && choose(e));
    template.after(item);
  }

  // Through the menu's own button, as GitHub's items do; it gives the focus back.
  function close(menu) {
    const button =
      document.querySelector(`[aria-haspopup][aria-expanded="true"]${DIFF_SETTINGS}`) ||
      document.querySelector('[aria-haspopup][aria-expanded="true"]');
    if (button) button.click();
    else menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  }

  // Watched even while switched off, so it can be switched back on from the menu.
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const menus = node.matches('ul[role="menu"]') ? [node] : node.querySelectorAll('ul[role="menu"]');
        for (const menu of menus) if (menu.querySelector(DIFF_SETTINGS)) addItem(menu);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  function update(on) {
    for (const item of document.querySelectorAll(OUR_ITEM)) item.setAttribute("aria-checked", String(!on));
  }

  return { update };
})();
