import { defineConfig, devices } from "@playwright/test";

// Served under a sub-path, like a GitHub Pages project site, so base-path mistakes fail here first.
const BASE_PATH = "/fovea";
const PORT = 4173;
const SITE = `http://localhost:${PORT}${BASE_PATH}/`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  // Parallel browsers on a busy desktop starve the static server and pages time out; CI runners are idle.
  workers: process.env.CI ? undefined : 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Pixel 7"],
    baseURL: SITE,
    serviceWorkers: "block", // the network mocks must see every request
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run build && node scripts/serve-out.mjs",
    url: SITE,
    env: { BASE_PATH, PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
