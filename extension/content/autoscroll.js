"use strict";
/* exported Autoscroll */
/* global Dom, Settings, Files */

// Middle-click autoscroll over a diff. Chrome's own would find nothing to scroll
// sideways (lines are not user-scrollable) and only move the page, so inside diffs
// this takes over: sideways movement scrolls the column clicked, up and down the
// page (or pane). It looks and moves like Chrome's: an origin marker, direction
// cursors, a 15px dead zone, and speed growing with distance^2.2.
// Click to start, then click or press Esc to stop; or hold, move, and release.
const Autoscroll = (() => {
  const DEAD_ZONE = 15;
  const DIRECTIONS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
  let active = null;

  const speed = (d) => (Math.abs(d) < DEAD_ZONE ? 0 : Math.sign(d) * 0.008 * Math.abs(d) ** 2.2); // px/s

  // Cursors like Chrome's panning ones: a dot, with an arrow pointing the way.
  const cursors = {};
  {
    const svg = (body) =>
      `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'>${body}</svg>`;
    const dot = "<circle cx='16' cy='16' r='3' fill='%23333' stroke='white' stroke-width='1.5'/>";
    const arrow = (deg) =>
      `<path transform='rotate(${deg} 16 16)' d='M16 2l6 8h-12z' fill='%23333' stroke='white' stroke-width='1.5' stroke-linejoin='round'/>`;
    const urls = { mid: svg(dot + [0, 90, 180, 270].map(arrow).join("")) };
    DIRECTIONS.forEach((name, i) => (urls[name] = svg(dot + arrow(i * 45))));
    for (const [name, url] of Object.entries(urls)) cursors[name] = `url("${url}") 16 16, all-scroll`;
    // Load them ahead, so the first use of each does not stall a frame.
    requestIdleCallback(() => Object.values(urls).forEach((url) => (new Image().src = url)));
  }

  function direction(dx, dy) {
    if (Math.abs(dx) < DEAD_ZONE && Math.abs(dy) < DEAD_ZONE) return "mid";
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = up, clockwise
    return DIRECTIONS[Math.round(((angle + 360) % 360) / 45) % 8];
  }

  function setCursor(dir) {
    if (active.dir === dir) return;
    active.dir = dir;
    active.layer.style.cursor = cursors[dir]; // restyles the layer only, not the page
  }

  // Each frame moves by speed x elapsed time, keeping fractions, so motion is even.
  function step(now) {
    const a = active;
    if (!a) return;
    const col = a.st.cols[a.key];
    if (!col || Files.stateOf(a.st.table) !== a.st || !a.st.table.isConnected) return stop();
    const dt = Math.min(now - a.last, 100) / 1000;
    a.last = now;
    // More than Chrome's rounding means something else moved it: go on from there.
    const slack = 2 / devicePixelRatio;
    if (Math.abs(col.pos - a.x) > slack) a.x = col.pos;
    if (Math.abs(a.scroller.scrollTop - a.y) > slack) a.y = a.scroller.scrollTop;
    const vx = speed(a.pointer.x - a.origin.x);
    const vy = speed(a.pointer.y - a.origin.y);
    // Vertical first, so the lines moved below are the ones on screen after it.
    if (vy) {
      const y = Math.max(0, a.y + vy * dt);
      a.scroller.scrollTop = y;
      // Stopped at an end (which moves as GitHub loads more files).
      a.y = Math.abs(a.scroller.scrollTop - y) > slack ? a.scroller.scrollTop : y;
    }
    if (vx) {
      const max = Math.max(0, col.track.scrollWidth - col.track.clientWidth); // grows as lines arrive
      a.x = Math.min(max, Math.max(0, a.x + vx * dt));
      Files.setColumn(a.st, a.key, a.x);
    }
    a.frame = requestAnimationFrame(step);
  }

  function start(event, track) {
    const { table, key } = Files.ownerOf(track);
    const st = Files.stateOf(table);
    // A transparent layer over the page carries the cursor and the origin marker,
    // and keeps hover effects and text selection out of the way.
    const layer = document.createElement("div");
    layer.className = "unwrap-autoscroll-layer";
    layer.setAttribute("aria-hidden", "true");
    const marker = document.createElement("div");
    marker.className = "unwrap-autoscroll-icon";
    marker.style.left = `${event.clientX}px`;
    marker.style.top = `${event.clientY}px`;
    layer.append(marker);
    document.documentElement.append(layer);
    st.scroller = Dom.scrollerOf(table);
    st.autoscroll = true; // it keeps this file's lines in place itself
    const origin = { x: event.clientX, y: event.clientY };
    active = {
      st,
      key,
      layer,
      origin,
      pointer: { ...origin },
      scroller: st.scroller,
      x: st.cols[key].pos,
      y: st.scroller.scrollTop,
      held: true,
      moved: false,
      last: performance.now(),
      dir: null,
      frame: 0,
    };
    setCursor("mid");
    active.frame = requestAnimationFrame(step);
  }

  function stop() {
    if (!active) return false;
    cancelAnimationFrame(active.frame);
    active.layer.remove();
    active.st.autoscroll = false;
    active = null;
    return true;
  }

  // The presses that start and stop autoscroll are its own: GitHub must not see
  // them, or it selects the line under the pointer. Pointer events come before
  // mouse events, so those are stopped too, and the click events that follow.
  let swallowClick = false;
  let swallowMenu = false; // the context menu after a right-press that stopped it
  let swallowTimer = 0;
  function swallowNext({ menu = false } = {}) {
    swallowClick = true;
    swallowMenu = menu;
    clearTimeout(swallowTimer);
    swallowTimer = setTimeout(() => (swallowClick = swallowMenu = false), 400); // never a later click
  }
  const owned = () => active || swallowClick;
  const interactive = (event) => event.target.closest("a, button, input, textarea, select, summary, [contenteditable]");
  const starts = (event) => Settings.active && event.button === 1 && !interactive(event);
  const swallow = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const capture = (type, handler) => document.addEventListener(type, handler, true);

  capture("pointerdown", (e) => {
    if (owned() || (starts(e) && Files.trackAt(e))) e.stopPropagation();
  });
  capture("pointerup", (e) => owned() && e.stopPropagation());
  capture("mousedown", (e) => {
    if (active) {
      stop(); // any press stops it and does nothing else, as in Chrome
      swallow(e);
      swallowNext({ menu: e.button === 2 });
      return;
    }
    const track = starts(e) && Files.trackAt(e);
    if (!track) return; // nothing to scroll sideways here: Chrome's own autoscroll
    swallow(e);
    start(e, track);
  });
  capture("mousemove", (e) => {
    if (!active) return;
    active.pointer = { x: e.clientX, y: e.clientY };
    const dx = e.clientX - active.origin.x;
    const dy = e.clientY - active.origin.y;
    if (Math.abs(dx) >= DEAD_ZONE || Math.abs(dy) >= DEAD_ZONE) active.moved = true;
    setCursor(direction(dx, dy));
  });
  capture("mouseup", (e) => {
    if (swallowClick) return e.stopPropagation();
    if (!active || e.button !== 1 || !active.held) return;
    active.held = false;
    // Held and moved: releasing stops it. A plain click keeps it going.
    if (active.moved) {
      stop();
      swallowNext();
    }
    swallow(e);
  });
  for (const type of ["click", "auxclick"]) {
    capture(type, (e) => {
      if (!swallowClick && !(active && e.button === 1)) return;
      if (swallowClick && !active && !swallowMenu) swallowClick = false;
      swallow(e);
    });
  }
  capture("contextmenu", (e) => {
    if (!swallowMenu && !active) return;
    swallowMenu = false;
    // Windows shows the menu on release, other systems on press: keep swallowing
    // the release (and its auxclick) while the button is still down.
    if (!(e.buttons & 2)) swallowClick = false;
    swallow(e);
  });
  capture("keydown", (e) => e.key === "Escape" && stop() && swallow(e));
  window.addEventListener("blur", stop);
  document.addEventListener("visibilitychange", stop);

  return {
    get running() {
      return Boolean(active);
    },
    stop,
  };
})();
