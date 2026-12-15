"use strict";
/* exported Scrolling */
/* global Dom, Settings, Files, Autoscroll */

// Scrolling a column by its scrollbar, Shift+wheel or a trackpad, and keeping
// lines in place as the page (or a pane) scrolls them into view.
const Scrolling = (() => {
  // Wheels over a diff file, line numbers included. Attached to each diff table,
  // so wheels elsewhere on GitHub never wait for this script.
  function onWheel(e) {
    if (!Settings.active || Autoscroll.running) return;
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (!dx || Math.abs(dx) < Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
    const track = Files.trackAt(e);
    if (!track) return;
    let unit = 1;
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE)
      unit = parseFloat(getComputedStyle(e.target.parentElement || document.body).lineHeight) || 16;
    if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = track.clientWidth;
    if (Files.scrollColumnBy(track, dx * unit)) e.preventDefault();
  }

  // A scrollbar or a line scrolled (a drag, find in page, a script): its column
  // follows. Anything else that scrolled is a container (the page, a pane).
  document.addEventListener(
    "scroll",
    (e) => {
      if (!Settings.active) return;
      const el = e.target === document ? document.scrollingElement || document.documentElement : e.target;
      if (!(el instanceof Element)) return;
      let owner = Files.ownerOf(el);
      if (!owner && el.matches(Dom.LINE)) {
        const td = el.closest(Dom.CODE_CELL);
        if (!td) return;
        owner = { table: td.closest(Dom.TABLE), key: td.dataset.unwrapCol };
      }
      if (!owner) return Files.scrolled(el);
      const st = owner.table && Files.stateOf(owner.table);
      const col = st?.cols[owner.key];
      if (col && el.scrollLeft !== col.pos) Files.setColumn(st, owner.key, el.scrollLeft, el);
    },
    true,
  );

  return { onWheel };
})();
