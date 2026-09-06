import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Mirrors the `@` alias in vite.config.ts. Without it, any test that pulls
  // in a module from src/ fails to resolve at import time rather than failing
  // an assertion, which reads like a broken test rather than a config gap.
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    include: ["server/**/*.test.ts", "src/**/*.test.ts"],
    globals: true,
  },
});
