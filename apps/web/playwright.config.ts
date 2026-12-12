import { defineConfig } from "@playwright/test";

// E2E drives the real app against local Supabase (`supabase start`, then `pnpm supabase:env`). Locally it reuses a running `next dev`.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  webServer: {
    command: "pnpm next dev -p 3000",
    url: "http://localhost:3000/start",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
