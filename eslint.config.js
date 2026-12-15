const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    // Content scripts share one scope, each declaring what it provides
    // (/* exported */) and what it uses (/* global */).
    files: ["extension/content/*.js", "scripts/inspect-diff.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser, ...globals.webextensions } },
  },
  {
    files: ["extension/background.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.serviceworker, ...globals.webextensions } },
  },
  {
    // Node, plus the browser for code the tests run in the page or the extension.
    files: ["test/**/*.js", "*.config.js"],
    languageOptions: { sourceType: "commonjs", globals: { ...globals.node, ...globals.browser, chrome: "readonly" } },
  },
  {
    // Node, plus the browser for code they run in the page.
    files: ["scripts/**/*.mjs"],
    languageOptions: { sourceType: "module", globals: { ...globals.node, ...globals.browser } },
  },
];
