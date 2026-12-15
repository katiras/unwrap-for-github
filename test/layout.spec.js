const { test, expect, PAGES } = require("./harness");

test.describe("layout", () => {
  test("split view keeps GitHub's two halves, with every line on one row", async ({ gh }) => {
    await gh.open(PAGES.commit);
    await gh.view("Split");
    for (const i of [0, 1]) {
      expect(await gh.t("keys", i)).toEqual(["0", "1"]);
      expect(await gh.t("widths", i)).toEqual(await gh.t("githubWidths", i));
      const [, left, , right] = await gh.t("widths", i);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
      const heights = await gh.t("rowHeights", i);
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(4);
      expect(await gh.t("tracks", i)).toHaveLength(2);
    }
    await gh.setEnabled(false);
    expect(await gh.wraps(0), "wraps without the extension").toBe(true);
  });

  test("the page never gets wider than the window", async ({ gh, page }) => {
    for (const width of [700, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const name of ["commit", "long"]) {
        await gh.open(PAGES[name]);
        expect(await gh.t("pageFits"), `${name} at ${width}px`).toBe(true);
      }
    }
  });

  test("a file whose lines all fit gets no scrollbar", async ({ gh }) => {
    await gh.open(PAGES.mixed);
    // CHANGELOG.md and doc/api/tls.md, then the v22 changelog with lines of up to 275 characters.
    expect((await gh.t("track", 0, 0)).idle).toBe(true);
    expect((await gh.t("track", 1, 0)).idle).toBe(true);
    expect((await gh.t("track", 2, 0)).idle).toBe(false);
  });

  test("scrolled code never covers the line numbers", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    await gh.view("Split");
    await gh.scrollColumn(0, 0, 120);
    await gh.scrollColumn(0, 1, 200);
    await gh.toTop(0);
    await gh.t("frames", 2);
    // What is just left of each code cell on screen (where GitHub's sticky file header isn't over it).
    const leftOfCode = await page.evaluate(() => {
      const table = window.__t.table(0);
      const seen = [0, 1].flatMap((key) =>
        window.__t.lines(0, key).map((line) => {
          const c = line.closest("td").getBoundingClientRect();
          const hit = document.elementFromPoint(c.left - 3, c.top + c.height / 2);
          if (!table.contains(hit)) return "covered by GitHub";
          return hit.closest("td").classList.contains("diff-line-number") ? "line numbers" : "code";
        }),
      );
      return [...new Set(seen)].filter((s) => s !== "covered by GitHub");
    });
    expect(leftOfCode).toEqual(["line numbers"]);
  });

  test("switching off restores GitHub exactly, and switching on restores the positions", async ({ gh, page }) => {
    await gh.open(PAGES.commit);
    const github = await gh.t("githubWidths", 0);
    await gh.toTop(0);
    await gh.scrollColumn(0, 0, 150);

    await gh.setEnabled(false);
    expect(await gh.t("widths", 0)).toEqual(github);
    const leftovers = await page.evaluate(() => ({
      bars: [...document.querySelectorAll(".unwrap-bar")].filter((b) => getComputedStyle(b).display !== "none").length,
      shifted: [...document.querySelectorAll(".diff-text-inner")].filter((e) => e.scrollLeft !== 0).length,
    }));
    expect(leftovers).toEqual({ bars: 0, shifted: 0 });

    await gh.setEnabled(true);
    expect((await gh.t("track", 0, 0)).pos).toBe(150);
    expect(await gh.t("offLines", 0)).toBe(0);
  });

  test("code lines and scrollbars are never Tab stops, and screen readers don't see the strip", async ({
    gh,
    page,
  }) => {
    await gh.open(PAGES.commit);
    // From the first file's header on, through both files.
    await page.locator('[data-telemetry-action="shared.file_header.collapse"]').first().focus();
    const focused = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      focused.push(
        await page.evaluate(() => {
          const el = document.activeElement;
          if (el.closest(".unwrap-bar")) return "scrollbar";
          if (el.matches(".diff-text-inner")) return "code line";
          return "other";
        }),
      );
    }
    expect(focused).not.toContain("scrollbar");
    expect(focused).not.toContain("code line");
    expect(await page.evaluate(() => window.__t.bar(0).getAttribute("aria-hidden"))).toBe("true");
  });
});
