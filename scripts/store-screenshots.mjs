// Takes the Chrome Web Store screenshots of the extension on real, signed-out GitHub pages, in GitHub's dark theme,
// into assets/store/. The store wants exactly 1280×800: a 1024×640 window drawn at 125% fills that with text big and
// sharp enough to read, where a 1280×800 window at 100% would show tiny, blurry text.
//
//   npm run screenshots
import { chromium } from "@playwright/test";
import { resolve } from "node:path";

const EXTENSION = resolve("extension");
const OUT = resolve("assets/store");
const COMMIT = "https://github.com/github/docs/commit/72949993e4b5453630db1d8feb226f71caf1502d";
const LONG = "https://github.com/react/react/commit/52685a75039846fafec16d174e743d4525591ce7";
const GEAR = '[data-telemetry-action*="diff_settings"][aria-haspopup]';

const context = await chromium.launchPersistentContext("", {
  channel: "chromium", // the headless shell cannot run extensions
  viewport: { width: 1024, height: 640 },
  deviceScaleFactor: 1.25,
  colorScheme: "dark",
  ignoreDefaultArgs: ["--hide-scrollbars"], // the extension's scrollbars are the point
  args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
});
const page = await context.newPage();

// Open a page, wait until the extension has placed every scrollbar, and give the diff the room of GitHub's file tree.
async function open(url) {
  await page.goto(url);
  await page.waitForSelector(".unwrap-bar .unwrap-track", { timeout: 30_000 });
  const tree = page
    .locator('[data-testid="collapse-file-tree-button"][aria-expanded="true"]')
    .filter({ visible: true });
  if (await tree.count()) await tree.first().click();
  await page.waitForTimeout(1500);
}
const gear = () => page.locator(GEAR).filter({ visible: true });
async function splitView() {
  await gear().click();
  await page.locator('[role="menuitemradio"]', { hasText: "Split" }).click();
  await page.waitForFunction(() => document.querySelector("table[data-diff-anchor] col:nth-child(4)"));
  await page.waitForTimeout(1500);
}
// Scroll the page to a file's header, then each of its columns to the given positions.
async function show(file, positions, above = 70) {
  await page.evaluate(
    ([file, positions, above]) => {
      const table = document.querySelectorAll("table[data-diff-anchor]")[file];
      table.scrollIntoView({ block: "start", behavior: "instant" });
      window.scrollBy({ top: -above, behavior: "instant" });
      [...table.nextElementSibling.children].forEach((track, i) => (track.scrollLeft = positions[i] ?? 0));
    },
    [file, positions, above],
  );
  await page.waitForTimeout(800);
}
const shot = (name) => page.screenshot({ path: resolve(OUT, name) });

// 1. Split view: each side on its own line and scrollbar, one side scrolled.
await open(COMMIT);
await splitView();
await show(0, [0, 300]);
await shot("screenshot-1-split.png");

// 2. Switching off: Wrap lines in GitHub's own diff settings menu, from its toolbar above the files.
await gear().click();
await page.waitForSelector("[data-unwrap-item]");
await page.waitForTimeout(500);
await shot("screenshot-2-menu.png");
await page.keyboard.press("Escape");

// 3. Unified view: a long changelog, every entry on one line.
await open(LONG);
await show(0, [0], 0);
await page.evaluate(() => window.scrollBy({ top: 900, behavior: "instant" }));
await page.waitForTimeout(800);
await shot("screenshot-3-unified.png");

await context.close();
console.log(`Screenshots in ${OUT}`);
