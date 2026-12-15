// Renders assets/icon.svg (and assets/icon-16.svg, drawn for 16px and also used at 32px) to the PNGs
// the extension uses, the store images in assets/store/, and a preview sheet: every size on Chrome's
// light and dark toolbars, and the 16px icon magnified.
//
//   npm run icons [-- <source dir> <output dir>]
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [source = "assets", output = "extension/icons"] = process.argv.slice(2).map((p) => resolve(p));
const svg = readFileSync(join(source, "icon.svg"), "utf8");
const small = existsSync(join(source, "icon-16.svg")) ? readFileSync(join(source, "icon-16.svg"), "utf8") : svg;
const sized = (src, size) => src.replace(/<svg\b/, `<svg width="${size}" height="${size}"`);
const png = (size) => `data:image/png;base64,${readFileSync(join(output, `icon-${size}.png`)).toString("base64")}`;

const browser = await chromium.launch();
const page = await browser.newPage();

for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${sized(size <= 32 ? small : svg, size)}</body>`);
  await page.locator("svg").screenshot({ path: join(output, `icon-${size}.png`), omitBackground: true });
}

// Store images: the icon and the name, with the icon's added line running on across the whole image.
async function storeImage(file, width, height, iconShare) {
  const s = Math.round(height * iconShare); // icon size
  const x = Math.round(width * 0.07);
  const y = Math.round((height - s) / 2);
  const unit = s / 128; // the icon's own grid
  const lineTop = y + 59 * unit;
  const lineHeight = 10 * unit;
  const textLeft = x + s + 24 * unit;
  await page.setViewportSize({ width, height });
  await page.setContent(`<body style="margin:0;width:${width}px;height:${height}px;background:#0d1117;position:relative;overflow:hidden;
      font-family:'Segoe UI',system-ui,-apple-system,Helvetica,Arial,sans-serif;white-space:nowrap">
    <div style="position:absolute;left:${x + 100 * unit}px;top:${lineTop}px;right:0;height:${lineHeight}px;
      background:#3fb950;border-radius:${lineHeight / 2}px 0 0 ${lineHeight / 2}px"></div>
    <div style="position:absolute;left:${x}px;top:${y}px">${sized(svg, s)}</div>
    <div style="position:absolute;left:${textLeft}px;bottom:${height - lineTop + 14 * unit}px;color:#f0f6fc;
      font-size:${36 * unit}px;font-weight:700;line-height:1">Unwrap
      <span style="color:#9198a1;font-weight:400;font-size:${18 * unit}px">for GitHub</span></div>
    <div style="position:absolute;left:${textLeft}px;top:${lineTop + lineHeight + 16 * unit}px;color:#9198a1;
      font-size:${14 * unit}px;line-height:1.3">Long lines in diffs stay on one line.</div>
  </body>`);
  await page.screenshot({ path: file });
}
const store = join(source, "store");
mkdirSync(store, { recursive: true });
await storeImage(join(store, "promo-440x280.png"), 440, 280, 0.42);
await storeImage(join(store, "social-1280x640.png"), 1280, 640, 0.54);

const toolbar = (background) => `
  <div style="background:${background};padding:12px 16px;display:flex;gap:18px;align-items:center">
    ${[16, 32, 48, 128].map((s) => `<img src="${png(s)}" width="${s}" height="${s}">`).join("")}
  </div>`;
const zoomed = (background) =>
  `<img src="${png(16)}" style="width:128px;height:128px;image-rendering:pixelated;background:${background}">`;
await page.setViewportSize({ width: 400, height: 200 });
await page.setContent(`<body style="margin:0">
  ${toolbar("#f1f3f4")}${toolbar("#35363a")}
  <div style="display:flex;gap:16px;padding:12px 16px">${zoomed("#f1f3f4")}${zoomed("#35363a")}</div>
</body>`);
const preview = join(tmpdir(), "unwrap-icons.png");
await page.screenshot({ path: preview, fullPage: true });
await browser.close();
console.log(`Rendered ${output}\nPreview: ${preview}`);
