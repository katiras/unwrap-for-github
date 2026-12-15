"use strict";
/* exported Tracker */
/* global Dom, Settings, Files, Scrolling */

// Keeps up with GitHub's page: files appear (and React re-renders them), rows and
// lines arrive as you expand or scroll, files leave, sizes change. Only what was
// added is looked at, never the whole page.
const Tracker = (() => {
  const { TABLE, TEXT_CELL, LINE, CODE_CELL } = Dom;
  const OURS = ".unwrap-bar, .unwrap-autoscroll-layer";
  const ADOPT_DELAY_MS = 120; // let a file finish rendering first
  const toAdopt = new Set(); // tables to take in full
  const toLayout = new Set(); // tables whose scrollbars need placing again
  const added = new Set(); // elements added since the last pass
  let removals = false;
  let frame = 0;
  let adoptTimer = 0;

  const resizes = new ResizeObserver((entries) => {
    for (const entry of entries) if (Files.stateOf(entry.target)) toLayout.add(entry.target);
    schedule();
  });

  function adopt(table) {
    const known = Files.stateOf(table);
    if (Files.adopt(table)) {
      if (known) return;
      resizes.observe(table);
      table.addEventListener("wheel", Scrolling.onWheel, { passive: false });
    } else if (known) {
      release(table);
    }
  }

  function release(table) {
    Files.release(table);
    resizes.unobserve(table);
    table.removeEventListener("wheel", Scrolling.onWheel);
  }

  function scheduleAdopt(table) {
    toAdopt.add(table);
    clearTimeout(adoptTimer);
    adoptTimer = setTimeout(() => {
      if (!Settings.active) return;
      const tables = [...toAdopt];
      toAdopt.clear();
      tables.forEach(adopt);
    }, ADOPT_DELAY_MS);
  }

  function schedule() {
    frame ||= requestAnimationFrame(pass);
  }

  // Tables gone from the page are let go; strips React dropped come back.
  function prune() {
    for (const st of Files.all()) {
      if (!st.table.isConnected) release(st.table);
      else if (!st.bar.isConnected) toLayout.add(st.table);
    }
  }

  // What an added element means: a new file (taken in full), new cells (tagged
  // with their column), or new lines or text in a line (whose width may grow).
  function look(el, newLines) {
    if (!el.isConnected || el.closest(OURS)) return;
    const tables = el.matches(TABLE) ? [el] : el.querySelectorAll(TABLE);
    if (tables.length) return tables.forEach(scheduleAdopt);
    const table = el.closest(TABLE);
    const st = table && Files.stateOf(table);
    if (!st) return table && scheduleAdopt(table);
    for (const td of el.matches(TEXT_CELL) ? [el] : el.querySelectorAll(TEXT_CELL)) {
      const key = st.keyByStart.get(Dom.columnStart(td));
      if (key === undefined) return scheduleAdopt(table); // a new column: the layout changed
      Dom.tagCell(td, key);
    }
    const lines = el.matches(LINE) ? [el] : [...el.querySelectorAll(LINE)];
    const within = el.closest(LINE);
    if (within) lines.push(within);
    const coded = lines.filter((line) => line.closest(CODE_CELL));
    if (coded.length) newLines.set(table, (newLines.get(table) || []).concat(coded));
  }

  function pass() {
    frame = 0;
    if (!Settings.active) return added.clear();
    Dom.ensureColumnRules(0); // puts them back if the page removed them
    const newLines = new Map(); // table -> lines
    for (const el of added) look(el, newLines);
    added.clear();
    for (const [table, lines] of newLines) {
      const st = Files.stateOf(table);
      if (st && Files.addLines(st, lines)) toLayout.add(table);
    }
    if (removals) {
      removals = false;
      prune();
    }
    for (const table of toLayout) {
      const st = Files.stateOf(table);
      if (st) Files.layout(st);
    }
    toLayout.clear();
  }

  new MutationObserver((records) => {
    if (!Settings.enabled) return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) added.add(node);
        else if (node.nodeType === Node.TEXT_NODE && node.parentElement) added.add(node.parentElement); // text in a line changed
      }
      if (record.removedNodes.length) removals = true;
    }
    if (added.size || removals) schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });

  function layoutAll() {
    for (const st of Files.all()) toLayout.add(st.table);
    schedule();
  }

  window.addEventListener("resize", () => {
    Dom.forgetScrollbarHeight(); // the page zoom changed it
    layoutAll();
  });
  document.fonts.addEventListener("loadingdone", () => {
    if (!Settings.active) return;
    Files.all().forEach(Files.measure);
    layoutAll();
  });

  // Switched on: put lines back where they were, and take in the page as it is now.
  function resume() {
    Files.all().forEach(Files.restore);
    document.querySelectorAll(TABLE).forEach(scheduleAdopt);
    removals = true;
    schedule();
  }

  return { resume };
})();
