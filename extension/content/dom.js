"use strict";
/* exported Dom */

// GitHub's diff markup and page geometry. Diff parts are found by GitHub's own
// data attributes (pull requests) or class names (commits); its generated class
// names (diffTextInner__YYVuoH) are a fallback.
const Dom = (() => {
  const ROOT_CLASS = "unwrap-on"; // on <html> while lines don't wrap; unwrap.css hangs off it
  const TABLE = 'table:is([data-diff-anchor], [class*="diffLines__"])';
  const TEXT_CELL = 'td:is([data-diff-cell="text"], .diff-text-cell, [class*="diffTextCell__"])';
  const LINE = ':is([data-diff-text-inner], .diff-text-inner, [class*="diffTextInner__"])';
  const CODE_CELL = "td[data-unwrap-col]"; // a text cell tagged with its column key, HIDDEN included
  const HIDDEN = "-"; // column key of text cells that are not shown

  function columnStart(td) {
    let start = 0;
    for (const cell of td.parentElement.cells) {
      if (cell === td) break;
      start += cell.colSpan || 1;
    }
    return start;
  }

  // Tags every text cell with its code column ("0", "1"...), counting the shown
  // columns from the left. Cells of a hidden column (Refined GitHub's one-column
  // files) get HIDDEN. Returns the column key for each column start.
  function assignColumns(table) {
    const cells = table.querySelectorAll(TEXT_CELL);
    const keyByStart = new Map();
    if (!cells.length) return keyByStart;
    const sample = [...table.rows].find((row) => row.querySelector(TEXT_CELL));
    const hidden = new Set();
    for (const cell of sample.querySelectorAll(TEXT_CELL)) {
      if (getComputedStyle(cell).display === "none") hidden.add(columnStart(cell));
    }
    const starts = [...new Set([...cells].map(columnStart))].filter((s) => !hidden.has(s)).sort((a, b) => a - b);
    starts.forEach((start, key) => keyByStart.set(start, String(key)));
    hidden.forEach((start) => keyByStart.set(start, HIDDEN));
    for (const cell of cells) tagCell(cell, keyByStart.get(columnStart(cell)));
    ensureColumnRules(starts.length);
    return keyByStart;
  }

  function tagCell(td, key) {
    if (td.dataset.unwrapCol !== key) td.dataset.unwrapCol = key;
  }

  const columnCount = (keyByStart) => [...keyByStart.values()].filter((key) => key !== HIDDEN).length;

  // unwrap.css gives columns 0-3 their scroll range; more columns get rules here,
  // in a style element that is put back if the page removes it.
  const extraRules = document.createElement("style");
  let rulesFor = 4;
  function ensureColumnRules(count) {
    for (; rulesFor < count; rulesFor++) {
      extraRules.textContent += `html.${ROOT_CLASS} td[data-unwrap-col="${rulesFor}"] { --unwrap-w: var(--unwrap-w${rulesFor}, 0px); }\n`;
    }
    if (extraRules.textContent && !extraRules.isConnected)
      (document.head || document.documentElement).append(extraRules);
  }

  // When a cell is hidden, the cells after it slide one column left, but the
  // <col> widths stay where they were. Fit the <col>s to the cells actually shown;
  // tables with nothing hidden keep GitHub's widths.
  function fitColumns(table) {
    const cols = [...table.querySelectorAll(":scope > colgroup > col")];
    const row = [...table.rows].find((r) => r.querySelector(TEXT_CELL));
    if (!cols.length || !row) return;
    const shown = [...row.cells].filter((cell) => getComputedStyle(cell).display !== "none");
    const widths = cols.map(() => ""); // "" = GitHub's own width
    if (shown.length < row.cells.length) {
      const lineNumbers = `${lineNumberWidth(table)}px`;
      let i = 0;
      for (const cell of shown) {
        for (let k = 0; k < (cell.colSpan || 1) && i < cols.length; k++, i++) {
          widths[i] = cell.matches(TEXT_CELL) ? "auto" : lineNumbers;
        }
      }
      widths.fill("0px", i);
    }
    cols.forEach((col, i) => {
      if (col.style.width !== widths[i]) col.style.width = widths[i];
    });
  }

  function lineNumberWidth(table) {
    const fromVar = parseFloat(getComputedStyle(table).getPropertyValue("--line-number-cell-width"));
    if (fromVar > 0) return fromVar;
    const fromCol = parseFloat(table.querySelector(":scope > colgroup > col[width]")?.getAttribute("width"));
    if (fromCol > 0) return fromCol;
    return table.querySelector('td:is([data-diff-cell="line-number"], .diff-line-number)')?.offsetWidth || 50;
  }

  const isPage = (el) => el === document.scrollingElement || el === document.documentElement;

  function scrollsVertically(el) {
    if (isPage(el)) return true;
    if (!el.isConnected) return false;
    const overflow = getComputedStyle(el).overflowY;
    return ["auto", "scroll", "overlay"].includes(overflow) && el.scrollHeight > el.clientHeight + 1;
  }

  // The element that scrolls a diff up and down: usually the page, or a pane.
  function scrollerOf(table) {
    for (let el = table.parentElement; el && el !== document.body && !isPage(el); el = el.parentElement) {
      if (scrollsVertically(el)) return el;
    }
    return document.scrollingElement || document.documentElement;
  }

  // The visible part of a scroller, in viewport coordinates.
  function viewOf(scroller) {
    if (isPage(scroller)) return { top: 0, bottom: innerHeight };
    const r = scroller.getBoundingClientRect();
    return { top: Math.max(0, r.top), bottom: Math.min(innerHeight, r.bottom) };
  }

  // Height of the system's horizontal scrollbar. Overlay scrollbars take no room,
  // but still need some to be seen and grabbed.
  let scrollbarHeight = null;
  function systemScrollbarHeight() {
    if (scrollbarHeight === null) {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden";
      document.documentElement.append(probe);
      scrollbarHeight = probe.offsetHeight - probe.clientHeight;
      probe.remove();
    }
    return Math.max(scrollbarHeight, 10);
  }
  const forgetScrollbarHeight = () => (scrollbarHeight = null);

  // Width of a line's own text (the ::after block that sets its range is not part of it).
  const range = document.createRange();
  function textWidth(line) {
    range.selectNodeContents(line);
    return range.getBoundingClientRect().width;
  }

  return {
    ROOT_CLASS,
    TABLE,
    TEXT_CELL,
    LINE,
    CODE_CELL,
    HIDDEN,
    columnStart,
    assignColumns,
    tagCell,
    columnCount,
    ensureColumnRules,
    fitColumns,
    scrollsVertically,
    scrollerOf,
    viewOf,
    systemScrollbarHeight,
    forgetScrollbarHeight,
    textWidth,
  };
})();
