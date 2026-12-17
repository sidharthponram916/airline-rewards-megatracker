import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60000,
  fullyParallel: false,
  use: { baseURL: "http://localhost:3123", trace: "retain-on-failure" },
  webServer: { command: "npm run build && npm run serve:static", url: "http://localhost:3123", timeout: 240000, reuseExistingServer: true },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
