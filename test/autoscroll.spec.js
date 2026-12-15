// Middle-click autoscroll, driven with real mouse input.
const { test, expect, PAGES } = require("./harness");

// Every press that reaches GitHub's page.
function spyOnPresses() {
  window.__seen = [];
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "auxclick"]) {
    document.addEventListener(type, (e) => window.__seen.push(`${type}:${e.button}`));
  }
}
const seen = (page) => page.evaluate(() => window.__seen.splice(0));

// The long commit scrolled 400px into its file; returns a point in its code.
async function open(gh) {
  await gh.page.addInitScript(spyOnPresses);
  await gh.open(PAGES.long);
  await gh.toTop(0, 400);
  return gh.t("pointIn", 0, 0);
}
const layer = (page) => page.evaluate(() => !!document.querySelector(".unwrap-autoscroll-layer"));
const pos = (page) => page.evaluate(() => ({ y: window.scrollY, x: window.__t.tracks(0)[0].scrollLeft }));

test.describe("middle-click autoscroll", () => {
  test("sideways scrolls the clicked column, up and down scrolls the page", async ({ gh, page }) => {
    const p = await open(gh);
    let before = await pos(page);
    await gh.startAutoscroll(p);
    expect(await page.evaluate(() => document.querySelector(".unwrap-autoscroll-layer").style.cursor)).toContain(
      "all-scroll",
    );
    await page.mouse.move(p.x + 120, p.y);
    await page.waitForTimeout(500);
    let after = await pos(page);
    expect(after.x - before.x).toBeGreaterThan(40);
    expect(after.y).toBe(before.y);
    expect(await gh.t("offLines", 0)).toBe(0);

    await page.mouse.move(p.x, p.y + 120);
    await gh.t("frames", 2); // the sideways motion stops
    before = await pos(page);
    await page.waitForTimeout(500);
    after = await pos(page);
    expect(after.y - before.y).toBeGreaterThan(40);
    expect(after.x).toBe(before.x);
    await gh.stopAutoscroll();
  });

  test("moves nothing within 15px of the click, and faster the farther away", async ({ gh, page }) => {
    const p = await open(gh);
    const run = async (dx) => {
      await gh.scrollColumn(0, 0, 0);
      await gh.startAutoscroll(p);
      await page.mouse.move(p.x + dx, p.y);
      await page.waitForTimeout(500);
      const moved = (await pos(page)).x;
      await gh.stopAutoscroll();
      return moved;
    };
    expect(await run(10)).toBe(0);
    const near = await run(40);
    const far = await run(120);
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near * 3);
  });

  test("stops on a click, on Esc and when switched off, and GitHub never sees its presses", async ({ gh, page }) => {
    const p = await open(gh);
    await seen(page);
    for (const stop of [() => gh.stopAutoscroll(), () => page.keyboard.press("Escape"), () => gh.setEnabled(false)]) {
      await gh.startAutoscroll(p);
      await page.mouse.move(p.x + 80, p.y);
      await page.waitForTimeout(150);
      await stop();
      expect(await layer(page)).toBe(false);
      const stopped = await pos(page);
      await page.waitForTimeout(250);
      expect(await pos(page)).toEqual(stopped);
    }
    expect(await seen(page)).toEqual([]);
  });

  test("outside the code, on links and over files with nothing to scroll, it is left to Chrome", async ({
    gh,
    page,
  }) => {
    await page.addInitScript(spyOnPresses);
    await gh.open(PAGES.mixed);
    for (const name of ["the page heading", "a link", "a file with only short lines"]) {
      const p = await page.evaluate((name) => {
        const el = {
          "the page heading": () => document.querySelector("h1"),
          "a link": () => document.querySelector('a[href*="/commit/"]'),
          "a file with only short lines": () => window.__t.table(0).querySelector('td[data-unwrap-col="0"]'),
        }[name]();
        el.scrollIntoView({ block: "center", behavior: "instant" });
        if (el.matches("a")) el.addEventListener("auxclick", (e) => e.preventDefault(), { once: true }); // no new tab
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + 5), y: Math.round(r.top + r.height / 2) };
      }, name);
      await seen(page);
      await gh.startAutoscroll(p);
      expect(await layer(page), name).toBe(false);
      expect(await seen(page), name).toContain("mousedown:1");
      await page.keyboard.press("Escape"); // ends Chrome's own autoscroll
      await page.waitForTimeout(100);
    }
  });
});
