const { defineConfig } = require("@playwright/test");

// The tests open real github.com pages, so a run needs the network and GitHub up.
module.exports = defineConfig({
  testDir: "test",
  timeout: 90_000,
  workers: 2,
  retries: process.env.CI ? 1 : 0, // the odd slow or failed page load on CI's network
  reporter: [["list"]],
});
