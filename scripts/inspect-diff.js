// Diagnostic for Unwrap for GitHub. If lines wrap again, the layout looks wrong
// or the page gets wider than the window, paste this into the DevTools console on
// the diff page (it copies a report to the clipboard; paste it into a GitHub issue).
// It only reads the page; for a moment it switches the extension's styles off to
// measure GitHub's own layout, then puts them back.
/* global copy */ // DevTools' console helper
(() => {
  const html = document.documentElement;
  const px = (n) => Math.round(n);
  const TABLE = 'table:is([data-diff-anchor], [class*="diffLines__"])';
  const TEXT = 'td:is([data-diff-cell="text"], .diff-text-cell, [class*="diffTextCell__"])';
  const INNER = ':is([data-diff-text-inner], .diff-text-inner, [class*="diffTextInner__"])';
  const label = (e) =>
    e.tagName.toLowerCase() +
    (e.id ? `#${e.id}` : "") +
    (String(e.className).trim() ? "." + String(e.className).trim().split(/\s+/).slice(0, 3).join(".") : "");
  const attrs = (e) =>
    Object.fromEntries(
      [...e.attributes]
        .filter((a) => a.name.startsWith("data-") || a.name === "role" || a.name === "colspan")
        .map((a) => [a.name, a.value.slice(0, 40)]),
    );

  const tables = [...document.querySelectorAll(TABLE)];
  const describe = (t) => {
    const row = [...t.rows].find((r) => [...r.querySelectorAll(TEXT)].some((c) => c.textContent.trim()));
    const widths = () =>
      row
        ? [...row.cells].map((c) =>
            getComputedStyle(c).display === "none" ? "hidden" : px(c.getBoundingClientRect().width),
          )
        : null;
    const on = html.classList.contains("unwrap-on");
    const withExt = widths();
    html.classList.remove("unwrap-on");
    const github = widths();
    if (on) html.classList.add("unwrap-on");
    const bar =
      t.nextElementSibling && t.nextElementSibling.classList.contains("unwrap-bar") ? t.nextElementSibling : null;
    const lines = [...t.querySelectorAll(INNER)];
    return {
      label: t.getAttribute("aria-label"),
      cls: String(t.className).slice(0, 120),
      tableLayout: getComputedStyle(t).tableLayout,
      colgroup: t.querySelector("colgroup") && t.querySelector("colgroup").outerHTML.slice(0, 200),
      lineNumberWidthVar: getComputedStyle(t).getPropertyValue("--line-number-cell-width"),
      widthsWithExtension: withExt,
      widthsGitHubOnly: github,
      rowCells: row ? [...row.cells].map((c) => ({ el: label(c).slice(0, 80), ...attrs(c) })) : null,
      codeColumns: [...new Set([...t.querySelectorAll("td[data-unwrap-col]")].map((c) => c.dataset.unwrapCol))],
      untaggedCodeCells: t.querySelectorAll(`${TEXT}:not([data-unwrap-col])`).length,
      lines: lines.length,
      wrappedLines: lines.filter(
        (e) => e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).lineHeight) * 1.6,
      ).length,
      lineOverflowX: lines[0] && getComputedStyle(lines[0]).overflowX,
      bar: bar && {
        cls: bar.className,
        tracks: [...bar.children].map((tr) => ({
          cls: tr.className,
          left: tr.style.left,
          width: tr.style.width,
          range: tr.scrollWidth - tr.clientWidth,
          pos: tr.scrollLeft,
        })),
      },
    };
  };

  // Elements sticking out past the right edge whose children don't: what widens the page.
  const vw = html.clientWidth;
  const over = [...document.body.querySelectorAll("*")].filter(
    (e) => e.getBoundingClientRect().right > vw + 1 && e.getBoundingClientRect().width > 0,
  );
  const overSet = new Set(over);
  const widening = over
    .filter((e) => ![...e.children].some((c) => overSet.has(c)))
    .slice(0, 8)
    .map((e) => label(e).slice(0, 100));

  const out = {
    url: location.pathname,
    chrome: (navigator.userAgent.match(/Chrome\/[\d.]+/) || [])[0],
    extensionOn: html.classList.contains("unwrap-on"),
    viewport: vw,
    pageWidth: html.scrollWidth,
    widestElements: widening,
    settingsMenuButton: !!document.querySelector('[data-telemetry-action*="diff_settings"][aria-haspopup]'),
    files: tables.length,
    firstFiles: tables.slice(0, 3).map(describe),
  };
  copy(JSON.stringify(out, null, 1));
  console.log("Copied to clipboard:", out);
})();
