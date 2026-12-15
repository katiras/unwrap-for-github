// Runs the real extension in Chromium on real, signed-out github.com pages, so Chrome injects it exactly as for
// a user. Every test also fails on any error the extension throws or logs (caught through the DevTools protocol,
// which sees the extension's isolated world). GitHub's own errors are not ours and are ignored.
const path = require("path");
const { test: base, expect, chromium } = require("@playwright/test");

const EXTENSION = path.resolve(__dirname, "../extension");

// Pages that never change: merged commits and pull requests in public repositories.
const COMMIT = "72949993e4b5453630db1d8feb226f71caf1502d";
const PAGES = {
  // GitHub's current diff view, which signed-out visitors get on commit pages.
  commit: `https://github.com/github/docs/commit/${COMMIT}`, // two files, lines up to 750 characters
  parent: "https://github.com/github/docs/commit/6c6156e23d1f3cd3a4425a4d1b0575c101895c78", // commit's parent: four files
  mixed: "https://github.com/nodejs/node/commit/ae7b9199267c6eda37dc49bc8b014ba403136ffa", // two of its three files have only short lines
  long: "https://github.com/react/react/commit/52685a75039846fafec16d174e743d4525591ce7", // 269 lines, a long page
  // GitHub's classic view, which signed-out visitors get everywhere else.
  pullFiles: "https://github.com/github/docs/pull/47297/files",
  pullCommit: "https://github.com/github/docs/pull/47297/commits/5f2f95e669c0fcc12250e8b864521f9510eadda9",
  compare: `https://github.com/github/docs/compare/${COMMIT}~1...${COMMIT}`,
  pullReview: "https://github.com/github/docs/pull/47335", // review comments quote long lines of the diff
  gist: "https://gist.github.com/defunkt/3910523/revisions", // revisions of a gist, from 2012
  wiki: "https://github.com/microsoft/vscode/wiki/How-to-Contribute/_compare/36cc5e7918d0c751663f71c8f73d599605ac56a0...86f2277e6da5642da9fbbeb9dc6972e60eda62e0",
};

// Measuring helpers, defined in the page (main world) before it loads. Files are numbered in page order.
function pageHelpers() {
  // Both of GitHub's markups: data attributes (pull requests, signed in) and class names (commits).
  const TEXT = 'td:is([data-diff-cell="text"], .diff-text-cell)';
  const LINE = ":is([data-diff-text-inner], .diff-text-inner)";
  const root = () => document.documentElement; // not there yet when this runs
  window.__t = {
    frame: () => new Promise((r) => requestAnimationFrame(() => r())),
    async frames(n) {
      for (let i = 0; i < n; i++) await this.frame();
    },
    tables: () => [...document.querySelectorAll("table[data-diff-anchor]")].filter((t) => t.querySelector(TEXT)),
    table(i = 0) {
      return this.tables()[i];
    },
    bar(i = 0) {
      const n = this.table(i).nextElementSibling;
      return n && n.classList.contains("unwrap-bar") ? n : null;
    },
    tracks(i = 0) {
      const b = this.bar(i);
      return b ? [...b.children] : [];
    },
    keys(i = 0) {
      return [
        ...new Set([...this.table(i).querySelectorAll("td[data-unwrap-col]")].map((c) => c.dataset.unwrapCol)),
      ].sort();
    },
    textRow(i = 0) {
      return [...this.table(i).rows].find((r) =>
        [...r.querySelectorAll(TEXT)].some((c) => c.textContent.trim().length > 2),
      );
    },
    widths(i = 0) {
      return [...this.textRow(i).cells].map((c) => Math.round(c.getBoundingClientRect().width));
    },
    // Widths with the extension's styles switched off for a moment: GitHub's own layout.
    githubWidths(i = 0) {
      root().classList.remove("unwrap-on");
      const w = this.widths(i);
      root().classList.add("unwrap-on");
      return w;
    },
    // Every file's code cells are taken in and its scrollbars are placed.
    ready() {
      const tables = this.tables();
      return (
        tables.length > 0 &&
        tables.every((t, i) => {
          if (!t.getClientRects().length) return true; // collapsed
          if (t.querySelector(`${TEXT}:not([data-unwrap-col])`)) return false;
          const tracks = this.tracks(i);
          const cols = this.keys(i).filter((k) => k !== "-").length;
          return (
            tracks.length === cols && tracks.every((tr) => tr.style.left !== "" || tr.classList.contains("unwrap-idle"))
          );
        })
      );
    },
    visible(el) {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
    },
    lines(i, key, all = false) {
      return [...this.table(i).querySelectorAll(`td[data-unwrap-col="${key}"] ${LINE}`)].filter(
        (e) => all || this.visible(e),
      );
    },
    textWidth(el) {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().width;
    },
    // The range a column should have: its longest line's text, less the width a line shows.
    columnRange(i, key) {
      const lines = this.lines(i, key, true).filter((e) => e.getClientRects().length);
      return Math.ceil(Math.max(...lines.map((e) => this.textWidth(e)))) - lines[0].clientWidth;
    },
    track(i, key) {
      const tr = this.tracks(i)[key];
      return {
        idle: tr.classList.contains("unwrap-idle"),
        range: tr.scrollWidth - tr.clientWidth,
        pos: tr.scrollLeft,
      };
    },
    // Lines on screen whose position differs from their column's scrollbar.
    offLines(i = 0) {
      let off = 0;
      this.tracks(i).forEach((tr, k) => {
        for (const e of this.lines(i, k)) if (e.scrollLeft !== tr.scrollLeft) off++;
      });
      return off;
    },
    // Drag a column's scrollbar to x.
    scrollColumn(i, key, x) {
      this.tracks(i)[key].scrollLeft = x;
    },
    // A point in a column's code, as near the middle of the window as possible: { x, y }.
    pointIn(i, key) {
      const mid = innerHeight / 2;
      const dist = (e) => Math.abs(e.getBoundingClientRect().top - mid);
      const el = this.lines(i, key).sort((a, b) => dist(a) - dist(b))[0];
      const r = el.closest("td").getBoundingClientRect();
      return { x: Math.round(r.left + 60), y: Math.round(r.top + r.height / 2) };
    },
    rowHeights(i = 0) {
      return [...this.table(i).rows]
        .filter((r) => r.querySelector(TEXT))
        .map((r) => Math.round(r.getBoundingClientRect().height));
    },
    pageFits: () => root().scrollWidth <= root().clientWidth,
    // Everything about the scrollbar strips that settles once the extension is done.
    barsSnapshot() {
      return [...document.querySelectorAll(".unwrap-bar")]
        .map((b) => b.className + [...b.children].map((t) => [t.className, t.style.left, t.style.width].join()).join())
        .join("|");
    },
  };
}

// The extension's service worker, found fresh each time: Chrome stops idle workers, and a test may reload it.
async function extensionWorker(context) {
  const find = () =>
    context
      .serviceWorkers()
      .find((w) => w.url().startsWith("chrome-extension://") && w.url().endsWith("/background.js"));
  let sw = find();
  for (let i = 0; !sw && i < 50; i++) {
    sw = await context.waitForEvent("serviceworker", { timeout: 200 }).catch(() => find());
  }
  if (!sw) throw new Error("the extension's service worker did not start");
  return sw;
}
async function inWorker(context, fn, arg) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await (await extensionWorker(context)).evaluate(fn, arg);
    } catch (e) {
      if (attempt >= 3) throw e; // a stopped worker: wake it and try again
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

const GEAR = '[data-telemetry-action*="diff_settings"][aria-haspopup]';

class GitHub {
  constructor(page) {
    this.page = page;
    this.context = page.context();
  }

  // Open a page and, where it uses GitHub's current diff view, wait until the extension has taken it in.
  async open(url) {
    await this.page.goto(url);
    await this.page.waitForSelector("table[data-diff-anchor], .blob-code-inner", { timeout: 30_000 });
    if (await this.page.locator("td.diff-text-cell, td[data-diff-cell]").count()) await this.ready();
  }
  // Every file has its scrollbars, and they have stopped changing.
  async ready() {
    await this.page.waitForFunction(() => window.__t?.ready(), null, { timeout: 20_000 });
    let last = null;
    for (let i = 0; i < 40; i++) {
      await this.t("frames", 2);
      const now = await this.t("barsSnapshot");
      if (now === last) return;
      last = now;
      await this.page.waitForTimeout(100);
    }
    throw new Error("the scrollbars kept changing");
  }
  t(name, ...args) {
    return this.page.evaluate(([n, a]) => window.__t[n](...a), [name, args]);
  }
  // Wait for the batch the extension writes once a column stops moving.
  async settle(ms = 300) {
    await this.page.waitForTimeout(ms);
    await this.t("frames", 2);
  }
  // A file at the top of the view, then the page scrolled on by dy. Instant, past GitHub's smooth scrolling: the
  // test goes on from there at once.
  toTop(i, dy = 0) {
    return this.page.evaluate(
      ([i, dy]) => {
        window.__t.table(i).scrollIntoView({ block: "start", behavior: "instant" });
        window.scrollBy({ top: dy, behavior: "instant" });
      },
      [i, dy],
    );
  }
  // Drag a column's scrollbar to x, and give the lines two frames to follow.
  async scrollColumn(i, key, x) {
    await this.t("scrollColumn", i, key, x);
    await this.t("frames", 2);
  }
  isOn() {
    return this.page.evaluate(() => document.documentElement.classList.contains("unwrap-on"));
  }
  // Wait until a tab (this one unless given) is switched on or off.
  switchedTo(on, page = this.page) {
    return page.waitForFunction((on) => document.documentElement.classList.contains("unwrap-on") === on, on);
  }
  // Long lines wrap: some rows are at least twice as tall as a one-line row.
  wraps(i = 0) {
    return this.page.evaluate((i) => {
      const heights = window.__t.rowHeights(i);
      return Math.max(...heights) >= 2 * Math.min(...heights);
    }, i);
  }
  async shiftWheel(p, dy = 120) {
    await this.page.mouse.move(p.x, p.y);
    await this.page.keyboard.down("Shift");
    await this.page.mouse.wheel(0, dy);
    await this.page.keyboard.up("Shift");
    await this.page.waitForTimeout(150);
  }
  // Middle-click autoscroll with real mouse input: a middle click at p starts it, a left click stops it.
  async startAutoscroll(p) {
    await this.page.mouse.move(p.x, p.y);
    await this.page.mouse.down({ button: "middle" });
    await this.page.mouse.up({ button: "middle" });
  }
  async stopAutoscroll() {
    await this.page.mouse.down();
    await this.page.mouse.up();
  }
  // GitHub's diff settings menu. It renders a second, hidden gear for narrow windows.
  gear() {
    return this.page.locator(GEAR).filter({ visible: true });
  }
  async openMenu() {
    await this.gear().click();
    await this.page.waitForSelector('ul[role="menu"] [data-unwrap-item]', { timeout: 10_000 });
  }
  async chooseWrapLines() {
    await this.openMenu();
    await this.page.click("[data-unwrap-item]");
  }
  menuState() {
    return this.page.evaluate((gear) => {
      const g = [...document.querySelectorAll(gear)].find((b) => b.getClientRects().length);
      return {
        open: !!document.querySelector('ul[role="menu"]'),
        expanded: g.getAttribute("aria-expanded"),
        focusOnGear: document.activeElement === g,
      };
    }, GEAR);
  }
  // GitHub's "Unified" or "Split" view, chosen in its menu: GitHub renders every file again.
  async view(name) {
    await this.gear().click();
    await this.page.locator('[role="menuitemradio"]', { hasText: name }).click();
    // Split view's tables have four columns, unified view's three.
    await this.page.waitForFunction(
      (cols) => window.__t.tables().every((t) => t.querySelectorAll("col").length === cols),
      name === "Split" ? 4 : 3,
      { timeout: 15_000 },
    );
    await this.ready();
  }
  async setEnabled(on) {
    await this.worker((v) => chrome.storage.sync.set({ enabled: v }), on);
    await this.switchedTo(on);
    if (on) await this.ready();
  }
  stored() {
    return this.worker(() => chrome.storage.sync.get({ enabled: true }).then((r) => r.enabled));
  }
  badge() {
    return this.worker(() => chrome.action.getBadgeText({}));
  }
  // Run fn in the extension's service worker.
  worker(fn, arg) {
    return inWorker(this.context, fn, arg);
  }
}

const test = base.extend({
  extContext: [
    async ({ headless }, use) => {
      const context = await chromium.launchPersistentContext("", {
        channel: "chromium", // full Chromium: the headless shell cannot run extensions
        headless, // --headed shows it
        viewport: { width: 1280, height: 800 },
        // As most people have it, whatever this machine's setting: GitHub then scrolls the page smoothly.
        reducedMotion: "no-preference",
        args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
      });
      await context.addInitScript(pageHelpers);
      await use(context);
      await context.close();
    },
    { scope: "worker" },
  ],

  page: async ({ extContext }, use, testInfo) => {
    await inWorker(extContext, () => chrome.storage.sync.set({ enabled: true }));
    // The extension's own errors, from every tab the test opens.
    const errors = [];
    const ours = (url, stack) =>
      [url, ...(stack?.callFrames || []).map((f) => f.url)].some((u) => u?.startsWith("chrome-extension://"));
    const watch = async (p) => {
      const cdp = await extContext.newCDPSession(p);
      cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) => {
        if (ours(d.url, d.stackTrace)) errors.push(d.exception?.description || d.text);
      });
      cdp.on("Runtime.consoleAPICalled", (e) => {
        if ((e.type === "error" || e.type === "assert") && ours(null, e.stackTrace))
          errors.push(e.args.map((a) => a.value ?? a.description).join(" "));
      });
      await cdp.send("Runtime.enable");
    };
    const onPage = (p) => watch(p).catch(() => {});
    extContext.on("page", onPage);
    const page = await extContext.newPage();
    await use(page);
    extContext.off("page", onPage);
    if (testInfo.status !== testInfo.expectedStatus) {
      // A file in the test's results folder, which CI uploads.
      const file = testInfo.outputPath("screenshot.png");
      if (await page.screenshot({ path: file, timeout: 5000 }).catch(() => null))
        await testInfo.attach("screenshot", { path: file, contentType: "image/png" });
    }
    // Each test starts afresh: the extension's cached setting and GitHub's split/unified choice live in each
    // site's storage and cookies.
    const settle = (p) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    for (const site of ["https://github.com/", "https://gist.github.com/"]) {
      const open = extContext.pages().find((p) => p.url().startsWith(site));
      if (open) await settle(open.evaluate(() => localStorage.clear()));
    }
    await extContext.clearCookies();
    // Close every tab the test opened, without ever waiting long on one.
    for (const p of extContext.pages()) await settle(p.close({ runBeforeUnload: false }));
    expect(errors, "errors in the extension").toEqual([]);
  },

  gh: async ({ page }, use) => {
    await use(new GitHub(page));
  },
});

const MENU_CLOSED = { open: false, expanded: "false", focusOnGear: true };

module.exports = { test, expect, extensionWorker, PAGES, MENU_CLOSED };
