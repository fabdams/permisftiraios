import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PERMIS_TEST_URL || "http://127.0.0.1:4173/permisftiraios/";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  timeout: 60_000,
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit-iphone", use: { ...devices["iPhone 13"], browserName: "webkit" } },
  ],
  webServer: process.env.PERMIS_TEST_URL ? undefined : {
    command: "node scripts/serve.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
