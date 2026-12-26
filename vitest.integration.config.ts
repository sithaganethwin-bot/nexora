import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Point envDir to a subdirectory that contains NO .env or .env.local files so
  // Vite/Vitest never auto-loads production `.env.local` during integration tests.
  envDir: path.resolve(__dirname, "./tests/integration"),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
