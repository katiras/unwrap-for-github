// Switching it on and off: GitHub's diff settings menu, the toolbar button, the setting across reloads.
const { test, expect, extensionWorker, PAGES, MENU_CLOSED } = require("./harness");

// Runs before the page's own scripts: whether html.unwrap-on is set as each diff table is inserted, and on the
// first frames.
function recordFirstPaint() {
  const on = () => document.documentElement.classList.contains("unwrap-on");
  window.__states = [];
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes)
        if (n.nodeType === 1 && n.querySelector?.("table[data-diff-anchor]")) window.__states.push(on());
  }).observe(document, { childList: true, subtree: true });
  let frames = 0;
  requestAnimationFrame(function frame() {
    window.__states.push(on());
    if (++frames < 10) requestAnimationFrame(frame);
  });
}

test.describe("switching", () => {
  test("Wrap lines in GitHub's diff settings menu switches every tab, by mouse or keyboard", async ({
    gh,
    page,
    extContext,
  }) => {
    await gh.open(PAGES.commit);
    const other = await extContext.newPage();
    await other.goto(page.url());
    for (const on of [false, true]) {
      await gh.openMenu();
      const item = page.locator("[data-unwrap-item]");
      expect(await item.getAttribute("role")).toBe("menuitemcheckbox");
      expect(await item.getAttribute("aria-checked")).toBe(String(on));
      if (on) {
        await item.focus();
        await page.keyboard.press("Enter");
      } else {
        await item.click();
      }
      await gh.switchedTo(on);
      expect(await gh.menuState()).toEqual(MENU_CLOSED);
      await expect.poll(() => gh.stored()).toBe(on);
      await gh.switchedTo(on, other);
    }
    await gh.ready();
    expect(await gh.wraps()).toBe(false);
  });

  test("the toolbar button switches every tab, and its badge says when it is off", async ({ gh }) => {
    await gh.open(PAGES.commit);
    // Tests cannot click Chrome's toolbar: check the button runs background.js's toggle(), then run it.
    expect(await gh.worker(() => chrome.action.onClicked.hasListener(self.toggle))).toBe(true);
    for (const on of [false, true]) {
      await gh.worker(() => self.toggle());
      await gh.switchedTo(on);
      expect(await gh.stored()).toBe(on);
      await expect.poll(() => gh.badge()).toBe(on ? "" : "off");
    }
  });

  test("a reloaded page is in the right state from its first paint", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    await page.addInitScript(recordFirstPaint);
    for (const on of [false, true]) {
      await gh.chooseWrapLines();
      await gh.switchedTo(on);
      await page.reload();
      await page.waitForFunction(() => window.__states?.length >= 10);
      expect(new Set(await page.evaluate(() => window.__states)), on ? "on" : "off").toEqual(new Set([on]));
    }
  });

  test("a change made while the page is still loading is not lost", async ({ gh, page }) => {
    // The page itself comes over a very slow connection (about 5s for its 46 KB), so it stays loading.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditionsByRule", {
      offline: false,
      matchedNetworkConditions: [
        { urlPattern: PAGES.commit, latency: 0, downloadThroughput: 10_000, uploadThroughput: -1 },
      ],
    });
    const loaded = page.goto(PAGES.commit, { waitUntil: "domcontentloaded" });
    await page.waitForURL(PAGES.commit, { waitUntil: "commit" });
    await page.waitForFunction(
      () => document.readyState === "loading" && document.documentElement?.classList.contains("unwrap-on"),
    );
    await gh.worker(() => chrome.storage.sync.set({ enabled: false }));
    expect(await page.evaluate(() => document.readyState)).toBe("loading");
    await loaded;
    await page.waitForTimeout(200);
    expect(await gh.isOn()).toBe(false);
  });

  test("after the extension is updated, an open tab keeps working and new pages get the new version", async ({
    gh,
    extContext,
  }) => {
    await gh.open(PAGES.commit);
    // Chrome only enables a reloaded unpacked extension again in developer mode.
    const settings = await extContext.newPage();
    await settings.goto("chrome://extensions");
    await settings.evaluate(
      () => new Promise((r) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, r)),
    );
    await settings.close();
    const old = await extensionWorker(extContext);
    const oldGone = new Promise((r) => old.once("close", r));
    await gh.worker(() => setTimeout(() => chrome.runtime.reload(), 50));
    await oldGone;

    // This tab's script has lost chrome.*, yet its menu still switches the tab.
    for (const on of [false, true]) {
      await gh.chooseWrapLines();
      await gh.switchedTo(on);
    }
    await gh.open(PAGES.commit);
    expect(await gh.t("tracks", 0)).toHaveLength(1);
    await gh.chooseWrapLines();
    await expect.poll(() => gh.stored()).toBe(false);
  });
});
