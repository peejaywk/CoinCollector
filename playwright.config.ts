import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/support/settings";

// Browser tests of the production build (`pnpm build` first), run behind a stand-in for
// Cloudflare Access: see e2e/support/stand-in.ts. `pnpm test:e2e` runs them.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node e2e/support/stand-in.ts",
    url: `${BASE_URL}/__stand-in/ready`,
    timeout: 120_000,
    reuseExistingServer: false,
    stderr: "pipe",
  },
});
