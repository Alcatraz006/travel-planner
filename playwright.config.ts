import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  use: { baseURL: "http://127.0.0.1:4310", trace: "retain-on-failure", launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {} },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 800 } } },
    { name: "tablet-768", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 900 }, hasTouch: true } },
    { name: "mobile-360", use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 800 }, isMobile: false, hasTouch: true } },
  ],
  webServer: {
    command: "pnpm exec next start --hostname 127.0.0.1 --port 4310",
    url: "http://127.0.0.1:4310",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { ROUTE_PROVIDER: "mock", NEXT_TELEMETRY_DISABLED: "1" },
  },
});
