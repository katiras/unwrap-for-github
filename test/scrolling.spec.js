const { test, expect, PAGES } = require("./harness");

// The docs commit in split view: two files, with long lines on both sides of each. The first file is at the top.
async function openSplit(gh) {
  await gh.open(PAGES.commit);
  await gh.view("Split");
  await gh.toTop(0);
}
const positions = async (gh) => [(await gh.t("track", 0, 0)).pos, (await gh.t("track", 0, 1)).pos];

test.describe("scrolling a column", () => {
  test("its scrollbar moves every line of that column on screen, and nothing else", async ({ gh, page }) => {
    await openSplit(gh);
    await gh.scrollColumn(0, 1, 170);
    const pos = await page.evaluate(() => {
      const at = (i, key, all) => window.__t.lines(i, key, all).map((e) => e.scrollLeft);
      return { right: at(0, 1), left: at(0, 0), otherFile: [...at(1, 0, true), ...at(1, 1, true)] };
    });
    expect(pos.right.length).toBeGreaterThan(3);
    expect(new Set(pos.right)).toEqual(new Set([170]));
    expect(new Set(pos.left)).toEqual(new Set([0]));
    expect(new Set(pos.otherFile)).toEqual(new Set([0]));
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("its range ends at the end of its longest line", async ({ gh }) => {
    await openSplit(gh);
    for (const i of [0, 1]) {
      for (const key of [0, 1]) {
        const { range } = await gh.t("track", i, key);
        expect(Math.abs(range - (await gh.t("columnRange", i, key))), `file ${i}, column ${key}`).toBeLessThanOrEqual(
          1,
        );
      }
    }
  });

  test("a line scrolled on its own (find in page, text selection) brings its column along", async ({ gh, page }) => {
    await openSplit(gh);
    await page.evaluate(() => (window.__t.lines(0, 1)[2].scrollLeft = 75));
    await gh.t("frames", 3);
    expect((await gh.t("track", 0, 1)).pos).toBe(75);
    expect(await gh.t("offLines", 0)).toBe(0);
  });

  test("Shift+wheel and sideways swipes scroll the column under the pointer; a plain wheel scrolls the page", async ({
    gh,
    page,
  }) => {
    await openSplit(gh);
    await gh.shiftWheel(await gh.t("pointIn", 0, 0));
    const [left, right] = await positions(gh);
    expect(left).toBeGreaterThan(0);
    expect(right).toBe(0);

    const p = await gh.t("pointIn", 0, 1);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(90, 0);
    await page.waitForTimeout(150);
    const swiped = await positions(gh);
    expect(swiped[0]).toBe(left);
    expect(swiped[1]).toBeGreaterThan(0);

    const y0 = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(y0);
    expect(await positions(gh)).toEqual(swiped);
    expect(await gh.t("offLines", 0)).toBe(0);
  });

  test("lines scrolling into view are already in place, on every frame", async ({ gh, page }) => {
    await gh.open(PAGES.long);
    await gh.toTop(0);
    await gh.scrollColumn(0, 0, 150);
    const off = await page.evaluate(async () => {
      let off = 0;
      for (let i = 0; i < 120; i++) {
        await window.__t.frame();
        off += window.__t.offLines(0);
        window.scrollBy(0, i < 60 ? 45 : -70);
      }
      return off;
    });
    expect(off).toBe(0);
  });
});
