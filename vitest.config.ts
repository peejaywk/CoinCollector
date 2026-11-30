import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/support/global-setup.ts"],
    setupFiles: ["tests/support/per-test-database.ts"],
    // The Cloudflare Access settings tests run with. Made-up values; they match `testAccess` in
    // tests/support/api.ts, which signs tokens with a key it generates for each run.
    env: {
      CF_ACCESS_TEAM_DOMAIN: "https://coincollector-test.cloudflareaccess.com",
      CF_ACCESS_AUD: "test-audience",
      COLLECTOR_EMAIL: "collector@example.com",
      CF_ACCESS_DEV_BYPASS: "",
      // Tests never call the real Numista: API tests use an in-memory fake, adapter tests a fake fetch.
      NUMISTA_API_KEY: "",
    },
    // Undoes vi.stubEnv after each test.
    unstubEnvs: true,
  },
});
