import { defineConfig, devices } from "@playwright/test";

// Avoids pulling @types/node into the browser-only tsconfig.
declare const process: { env: Record<string, string | undefined> };

const PORT = 4174;
const BASE_PATH = "/sebis-sight-reader/";

// iPad UI tests. Playwright's "webkit" is the WebKit engine (same as Safari) with the iPad's
// viewport, devicePixelRatio, touch and user agent emulated. It is NOT iOS Safari itself: the
// iOS font stack/CoreText is not emulated, so final confirmation still needs a real device.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: "./test-results",
  fullyParallel: true,
  // Headless WebKit starts failing to allocate large canvases when many instances run at once.
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "ipad-portrait", use: { ...devices["iPad Pro 11"] } },
    { name: "ipad-landscape", use: { ...devices["iPad Pro 11 landscape"] } },
    { name: "ipad-mini", use: { ...devices["iPad Mini"] } },
    { name: "ipad-mini-landscape", use: { ...devices["iPad Mini landscape"] } },
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Build to a separate folder so the tracked dist/ is not touched.
    command: `pnpm exec vite build --outDir .e2e-dist --emptyOutDir && pnpm exec vite preview --outDir .e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
