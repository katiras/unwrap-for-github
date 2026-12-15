"use strict";
/* exported Files */
/* global Dom */

// The code columns of each diff file: two in split view, one in unified. Every
// line of a column shares the column's position and scroll range (its longest
// line), and the column has a scrollbar in a strip pinned under the file.
//
// Lines are moved by script. Every write makes Chrome repaint, so only lines on
// or near the screen are written while a column moves; the rest follow in one
// batch once it stops, or as the page scrolls them into view.
//
// Files keeps each table's state and strip; tracker.js decides which tables to
// take in or let go, and attaches their observers and listeners.
const Files = (() => {
  const { LINE, CODE_CELL, HIDDEN } = Dom;
  const SETTLE_MS = 150;

  // table -> { table, bar, cols, keyByStart, scroller, settle, unmeasured, autoscroll }
  // col: { track, spacer, pos, width, left, right, idle }
  const states = new Map(); // released when the table leaves the page
  const owners = new WeakMap(); // scrollbar track -> { table, key }

  const stateOf = (table) => states.get(table);
  const ownerOf = (track) => owners.get(track);
  const all = () => [...states.values()];

  // ---- the scrollbar strip ----

  // Creates the file's state and strip, or a new strip if React dropped the old one.
  function setup(table, count) {
    let st = states.get(table);
    if (st && st.bar.isConnected && st.bar.previousElementSibling === table && st.cols.length === count) return st;
    const height = `${Dom.systemScrollbarHeight()}px`;
    const bar = document.createElement("div");
    bar.className = "unwrap-bar unwrap-idle";
    bar.setAttribute("aria-hidden", "true"); // a mouse-only extra: the code itself is what matters
    bar.style.height = height;
    const cols = [];
    for (let key = 0; key < count; key++) {
      const track = document.createElement("div");
      track.className = "unwrap-track unwrap-idle";
      track.tabIndex = -1;
      track.style.height = height;
      const spacer = document.createElement("div");
      spacer.className = "unwrap-spacer";
      track.append(spacer);
      bar.append(track);
      owners.set(track, { table, key });
      const old = st?.cols[key];
      cols.push({ track, spacer, pos: old?.pos ?? 0, width: old?.width ?? 0, left: 0, right: 0, idle: true });
    }
    table.after(bar);
    if (st) {
      if (st.bar !== bar) st.bar.remove();
      Object.assign(st, { bar, cols });
    } else {
      st = {
        table,
        bar,
        cols,
        keyByStart: new Map(),
        scroller: Dom.scrollerOf(table),
        settle: 0,
        unmeasured: false,
        autoscroll: false,
      };
      states.set(table, st);
    }
    return st;
  }

  function release(table) {
    const st = states.get(table);
    if (!st) return;
    clearTimeout(st.settle);
    st.bar.remove();
    st.cols.forEach((_, key) => table.style.removeProperty(`--unwrap-w${key}`));
    table.style.removeProperty("--unwrap-bar-h");
    states.delete(table);
  }

  // ---- positions ----

  // How far beyond the view lines must already be in place, and how far a batch reaches.
  const nearby = (view) => (view.bottom - view.top) / 2;
  const batch = (view) => (view.bottom - view.top) * 3;

  // Rows within `margin` px of the view, by binary search: rows are in order.
  function rowsNearView(st, margin) {
    const rows = st.table.rows;
    const view = Dom.viewOf(st.scroller);
    const top = view.top - margin;
    const bottom = view.bottom + margin;
    const r = st.table.getBoundingClientRect();
    if (!rows.length || r.bottom < top || r.top > bottom) return [];
    let lo = 0;
    let hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].getBoundingClientRect().bottom < top) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    for (let i = lo; i < rows.length && rows[i].getBoundingClientRect().top <= bottom; i++) out.push(rows[i]);
    return out;
  }

  // [line, col] for the lines of one column (or of all, key null) in the given rows.
  function* linesIn(st, rows, key) {
    for (const row of rows) {
      for (const td of row.cells) {
        const k = td.dataset.unwrapCol;
        if (k === undefined || k === HIDDEN || (key !== null && k !== String(key))) continue;
        const line = td.querySelector(LINE);
        if (line && st.cols[k]) yield [line, st.cols[k]];
      }
    }
  }

  // Puts the lines within `margin` of the view at their column's position.
  // check: only tell whether any is out of place.
  function syncLines(st, key, margin, check = false) {
    for (const [line, col] of linesIn(st, rowsNearView(st, margin), key)) {
      if (line.scrollLeft === col.pos) continue;
      if (check) return true;
      line.scrollLeft = col.pos;
    }
    return false;
  }

  // Moves a column to x. Chrome rounds scroll positions to whole screen pixels, so
  // the position kept is the one it applied: read back from the line or scrollbar
  // that moved (source), or from a line set to x.
  function setColumn(st, key, x, source = null) {
    const col = st.cols[key];
    if (!col) return;
    const lines = [...linesIn(st, rowsNearView(st, 0), key)].map(([line]) => line);
    let applied = source?.scrollLeft;
    if (!source) {
      const probe = lines[0] || st.table.querySelector(`${CODE_CELL}[data-unwrap-col="${key}"] ${LINE}`) || col.track;
      probe.scrollLeft = x;
      applied = probe.scrollLeft;
    }
    col.pos = applied;
    for (const line of lines) if (line !== source && line.scrollLeft !== applied) line.scrollLeft = applied;
    if (col.track !== source && col.track.scrollLeft !== applied) col.track.scrollLeft = applied;
    clearTimeout(st.settle);
    st.settle = setTimeout(
      () => states.get(st.table) === st && syncLines(st, null, batch(Dom.viewOf(st.scroller))),
      SETTLE_MS,
    );
  }

  // Scrolls a column by dx through its scrollbar, which keeps it within range.
  function scrollColumnBy(track, dx) {
    const owner = owners.get(track);
    const st = owner && states.get(owner.table);
    if (!st) return false;
    const before = track.scrollLeft;
    track.scrollLeft = before + dx;
    if (track.scrollLeft === before) return false;
    setColumn(st, owner.key, track.scrollLeft, track);
    return true;
  }

  // Puts the lines on screen back at their column's position (they lose it while
  // switched off); the rest follow in the settle batch.
  function restore(st) {
    st.cols.forEach((col, key) => col.pos && setColumn(st, key, col.pos));
  }

  // A container scrolled up or down: lines of its files coming into view take their
  // column's position before they are drawn. A file whose recorded scroller is not
  // this one, though this one holds it, had its layout changed (a pane came or
  // went): look for its scroller again.
  function scrolled(scroller) {
    for (const st of all()) {
      if (!st.table.isConnected) continue;
      if (st.scroller !== scroller) {
        if (!scroller.contains(st.table)) continue;
        if (!st.scroller.contains(scroller) && Dom.scrollsVertically(st.scroller)) continue;
        st.scroller = Dom.scrollerOf(st.table);
        if (st.scroller !== scroller) continue;
      }
      if (st.autoscroll || !st.cols.some((col) => col.pos)) continue;
      const view = Dom.viewOf(scroller);
      if (syncLines(st, null, nearby(view), true)) syncLines(st, null, batch(view));
    }
  }

  // ---- widths: each column's range is its longest line ----

  function setWidth(st, key, width) {
    const col = st.cols[key];
    if (!col || col.width === width) return;
    col.width = width;
    st.table.style.setProperty(`--unwrap-w${key}`, `${width}px`);
  }

  // Measures every line. Done once per file, and again when fonts change or a file
  // that was collapsed at first is shown.
  function measure(st) {
    const longest = st.cols.map(() => 0);
    let seen = 0;
    for (const [line] of linesIn(st, st.table.rows, null)) {
      if (!line.getClientRects().length) continue;
      const key = line.closest(CODE_CELL).dataset.unwrapCol;
      longest[key] = Math.max(longest[key], Dom.textWidth(line));
      seen++;
    }
    st.unmeasured = seen === 0;
    if (!st.unmeasured) longest.forEach((width, key) => setWidth(st, key, Math.ceil(width)));
  }

  // New or changed lines: put them in place, and widen their column if needed.
  // Returns whether a column grew.
  function addLines(st, lines) {
    let grew = false;
    for (const line of lines) {
      if (!line.isConnected || !line.getClientRects().length) continue;
      const key = line.closest(CODE_CELL)?.dataset.unwrapCol;
      const col = st.cols[key];
      if (!col) continue;
      if (col.pos && line.scrollLeft !== col.pos) line.scrollLeft = col.pos;
      const width = Math.ceil(Dom.textWidth(line));
      if (width > col.width) {
        setWidth(st, key, width);
        grew = true;
      }
    }
    return grew;
  }

  // ---- layout: each scrollbar sits under its column, sized to its range ----

  function setStyle(el, prop, value) {
    if (el.style[prop] !== value) el.style[prop] = value;
  }

  // A shown cell of the column with a line in it.
  function sampleCell(table, key) {
    const selector = `${CODE_CELL}[data-unwrap-col="${key}"]`;
    const usable = (td) => td?.getClientRects().length && td.querySelector(LINE);
    const first = table.querySelector(selector);
    return usable(first) ? first : [...table.querySelectorAll(selector)].find(usable);
  }

  function layout(st) {
    const table = st.table;
    if (!table.isConnected) return;
    if (st.unmeasured) measure(st);
    Dom.fitColumns(table);
    st = setup(table, st.cols.length);
    st.scroller = Dom.scrollerOf(table);
    const tableLeft = table.getBoundingClientRect().left;
    const height = `${Dom.systemScrollbarHeight()}px`;
    setStyle(st.bar, "height", height);
    const wasShown = !st.bar.classList.contains("unwrap-idle");
    let scrollable = false;
    st.cols.forEach((col, key) => {
      setStyle(col.track, "height", height);
      const cell = sampleCell(table, key);
      const rect = cell?.getBoundingClientRect();
      const range = cell ? col.width - cell.querySelector(LINE).clientWidth : 0;
      col.idle = range <= 0;
      col.track.classList.toggle("unwrap-idle", col.idle);
      if (!cell) return;
      col.left = rect.left - tableLeft;
      col.right = rect.right - tableLeft;
      setStyle(col.track, "left", `${col.left}px`);
      setStyle(col.track, "width", `${rect.width}px`);
      if (col.idle) {
        if (col.pos) setColumn(st, key, 0);
        return;
      }
      scrollable = true;
      setStyle(col.spacer, "width", `${rect.width + range}px`);
      if (col.track.scrollLeft === col.pos) return;
      if (wasShown) {
        // The scrollbar moved and its scroll event is still to come (a drag), or its range shrank: lines follow.
        setColumn(st, key, col.track.scrollLeft, col.track);
      } else {
        // A strip just created or shown again: scroll positions don't survive display: none. Show it, then restore.
        st.bar.classList.remove("unwrap-idle");
        col.track.scrollLeft = col.pos;
      }
    });
    st.bar.classList.toggle("unwrap-idle", !scrollable);
    // Things brought into view (Tab focus, find in page) stop above the strip.
    const margin = scrollable ? height : "0px";
    if (table.style.getPropertyValue("--unwrap-bar-h") !== margin) table.style.setProperty("--unwrap-bar-h", margin);
  }

  // Takes a table in full: its columns, widths and scrollbars. Returns its state,
  // or null if it has no code to scroll.
  function adopt(table) {
    if (!table.isConnected) return null;
    const keyByStart = Dom.assignColumns(table);
    const count = Dom.columnCount(keyByStart);
    if (!count) return null;
    Dom.fitColumns(table);
    const st = setup(table, count);
    st.keyByStart = keyByStart;
    measure(st);
    layout(st);
    for (const [line, col] of linesIn(st, table.rows, null))
      if (col.pos && line.scrollLeft !== col.pos) line.scrollLeft = col.pos;
    return st;
  }

  // The scrollbar of the code column under the pointer, if it has anything to
  // scroll. Over line numbers: the code they number, to their right. Elsewhere
  // (hunk rows): the nearest column.
  function trackAt(event) {
    const table = event.target.closest?.(Dom.TABLE);
    const st = table && states.get(table);
    if (!st) return null;
    let cell = event.target.closest(CODE_CELL);
    for (let td = cell ? null : event.target.closest("td"); td && !cell; td = td.nextElementSibling) {
      if (td.matches(CODE_CELL) && td.dataset.unwrapCol !== HIDDEN) cell = td;
    }
    let col = cell && st.cols[cell.dataset.unwrapCol];
    if (!col) {
      const x = event.clientX - table.getBoundingClientRect().left;
      let best = Infinity;
      for (const c of st.cols) {
        const distance = Math.max(c.left - x, x - c.right, 0);
        if (!c.idle && distance < best) [best, col] = [distance, c];
      }
    }
    return col && !col.idle ? col.track : null;
  }

  return {
    stateOf,
    ownerOf,
    all,
    adopt,
    release,
    layout,
    measure,
    addLines,
    setColumn,
    scrollColumnBy,
    restore,
    scrolled,
    trackAt,
  };
})();
