import path from "node:path";
import { defineConfig } from "vitest/config";

// Integration tests talk to local Supabase; `pnpm supabase:env` writes .env.local.
try {
  process.loadEnvFile(path.join(__dirname, ".env.local"));
} catch {
  // Missing file: tests that need the database fail with a message that says what to run.
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { exclude: ["e2e/**", "node_modules/**", ".next/**"], testTimeout: 20_000 },
});
