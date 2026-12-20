import { defineConfig, devices } from "@playwright/test";

/**
 * Vishal Computers Seohara — Playwright config.
 *
 * Env:
 *   WEB_URL        web origin (default http://localhost:3000)
 *   API_URL        API origin, without /api/v1 (default http://localhost:4000)
 *   START_SERVERS  "1" to let Playwright start `apps/api` and `apps/web` (`npm run start`, i.e. production builds
 *                  that must already be built). Off by default: start the servers yourself.
 *   CI             set by CI; enables 1 retry and forbids test.only.
 *   ALLOW_WRITES   "1" to run tests that POST data (enquiries, stamp orders, rate limit). Off by default so the
 *                  suite is read-only. A global setup (e2e/support/write-guard.setup.ts) refuses to run with it
 *                  unless WEB_URL/api and API_URL reach the same API process using a database on this machine.
 *   SKIP_RATE_LIMIT "1" to skip the rate-limit test (it fills the per-IP limiter for the window).
 */
export const WEB_URL = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
const isCI = !!process.env.CI;
const RATE_LIMIT_SPEC = "**/rate-limit.api.spec.ts";

export default defineConfig({
  testDir: "./e2e",
  // Refuses ALLOW_WRITES=1 unless the web proxy and API_URL reach the same API on a local database.
  globalSetup: "./e2e/support/write-guard.setup.ts",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL: WEB_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    // The site scrolls smoothly unless reduced motion is asked for; clicks during a smooth scroll miss their target.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    {
      name: "desktop-chrome",
      testIgnore: RATE_LIMIT_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-chrome",
      // API contract specs (*.api.spec.ts) are browser-independent: run them once, on desktop.
      testIgnore: [RATE_LIMIT_SPEC, "**/*.api.spec.ts"],
      // Pixel 5 emulation (Chromium, touch, mobile UA) narrowed to a 375 px wide viewport.
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } },
    },
    {
      // Fills the per-IP rate limiter, so it runs after the other projects. Alone: --project=rate-limit --no-deps
      name: "rate-limit",
      testMatch: RATE_LIMIT_SPEC,
      dependencies: ["desktop-chrome", "mobile-chrome"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer:
    process.env.START_SERVERS === "1"
      ? [
          {
            command: "npm --prefix ../apps/api run start",
            url: `${API_URL}/api/v1/health`,
            reuseExistingServer: true,
            timeout: 120_000,
            stdout: "pipe",
          },
          {
            command: "npm --prefix ../apps/web run start",
            url: WEB_URL,
            reuseExistingServer: true,
            timeout: 120_000,
            stdout: "pipe",
          },
        ]
      : undefined,
});
