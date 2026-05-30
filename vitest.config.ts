import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, ".")
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["server/**/*.ts", "lib/**/*.ts"],
      exclude: [
        "server/restate/**",
        "**/*.d.ts",
        "**/node_modules/**"
      ],
      thresholds: {
        statements: 25,
        branches: 20,
        functions: 25,
        lines: 25
      }
    }
  }
});
