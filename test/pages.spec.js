// Every kind of GitHub page that shows a diff, as a signed-out visitor sees it. A failure here usually means
// GitHub changed its markup.
const { test, expect, PAGES } = require("./harness");

// GitHub's current diff view: commit pages.
for (const name of ["commit", "mixed", "long"]) {
  test(`${name}: every line on one row, in GitHub's own column widths`, async ({ gh }) => {
    await gh.open(PAGES[name]); // and waits until every file has its scrollbars
    const files = await gh.page.evaluate(() => window.__t.tables().length);
    for (let i = 0; i < files; i++) {
      expect(await gh.t("widths", i), `file ${i}`).toEqual(await gh.t("githubWidths", i));
      const heights = await gh.t("rowHeights", i);
      expect(Math.max(...heights) - Math.min(...heights), `file ${i}`).toBeLessThanOrEqual(4);
    }
    expect(await gh.t("pageFits")).toBe(true);
  });
}

// GitHub's classic diff view: pull requests, single commits in them, comparisons, review comments, gist revisions,
// wiki edits.
for (const name of ["pullFiles", "pullCommit", "compare", "pullReview", "gist", "wiki"]) {
  test(`${name}: every line on one row, long ones scroll in their file's box`, async ({ gh, page }) => {
    await gh.open(PAGES[name]);
    expect(await gh.isOn()).toBe(true);
    const r = await page.evaluate(() => {
      const heights = [...document.querySelectorAll("td.blob-code:not(.blob-code-hunk)")] // hunk headers are taller
        .map((td) => td.getBoundingClientRect().height)
        .filter((h) => h > 0);
      const boxes = [...document.querySelectorAll(":is(.js-blob-wrapper, .blob-wrapper)")];
      return {
        lines: heights.length,
        oneRow: Math.max(...heights) - Math.min(...heights) <= 4,
        scrolls: boxes.some((box) => box.scrollWidth > box.clientWidth),
        pageFits: window.__t.pageFits(),
      };
    });
    expect(r.lines).toBeGreaterThan(2);
    expect(r).toMatchObject({ oneRow: true, scrolls: true, pageFits: true });
  });
}
