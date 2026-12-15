// GitHub keeps changing the page under the extension: it renders every file again when the view changes, adds
// rows when a hunk is expanded, removes a collapsed file, and loads another commit without a page load.
const { test, expect, PAGES } = require("./harness");

test.describe("keeping up with GitHub", () => {
  test("files rendered again in another view are taken in, there and back", async ({ gh }) => {
    await gh.open(PAGES.commit);
    await gh.view("Split");
    for (const i of [0, 1]) {
      expect(await gh.t("keys", i)).toEqual(["0", "1"]);
      expect(await gh.t("widths", i)).toEqual(await gh.t("githubWidths", i));
    }
    await gh.toTop(0);
    await gh.scrollColumn(0, 1, 160);
    expect(await gh.t("offLines", 0)).toBe(0);

    await gh.view("Unified");
    for (const i of [0, 1]) {
      expect(await gh.t("keys", i)).toEqual(["0"]);
      expect(await gh.t("widths", i)).toEqual(await gh.t("githubWidths", i));
    }
    await gh.toTop(0);
    await gh.scrollColumn(0, 0, 120);
    expect(await gh.t("offLines", 0)).toBe(0);
  });

  test("rows from an expanded hunk are taken in", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    const rows = await page.evaluate(() => window.__t.table(0).rows.length);
    await page.locator('button[aria-label^="Expand all lines"]').first().click();
    await page.waitForFunction((n) => window.__t.table(0).rows.length > n, rows, { timeout: 15_000 });
    await gh.ready();
    await gh.toTop(0, 200);
    await gh.scrollColumn(0, 0, 100);
    await gh.settle();
    expect(await gh.t("offLines", 0)).toBe(0);
    const { range } = await gh.t("track", 0, 0);
    expect(Math.abs(range - (await gh.t("columnRange", 0, 0)))).toBeLessThanOrEqual(1);
  });

  test("a collapsed file is taken in again when opened", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    const toggle = page.locator('[data-telemetry-action^="shared.file_header."]').first();
    await toggle.click();
    await page.waitForFunction(() => window.__t.tables().length === 1);
    await toggle.click();
    await page.waitForFunction(() => window.__t.tables().length === 2);
    await gh.ready();
    expect(await gh.t("widths", 0)).toEqual(await gh.t("githubWidths", 0));
    const track = await gh.t("track", 0, 0);
    expect(track.idle).toBe(false);
    expect(track.range).toBeGreaterThan(100);
  });

  test("another commit opened without a page load is taken in", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    await page.evaluate(() => (window.__samePage = true));
    await page.click(`a[href="${new URL(PAGES.parent).pathname}"]`);
    await page.waitForFunction(() => window.__t.tables().length === 4, null, { timeout: 20_000 }); // its four files
    await gh.ready();
    expect(await page.evaluate(() => window.__samePage)).toBe(true);
    for (let i = 0; i < 4; i++) {
      expect(await gh.t("widths", i), `file ${i}`).toEqual(await gh.t("githubWidths", i));
    }
    expect(await gh.t("pageFits")).toBe(true);
  });
});
