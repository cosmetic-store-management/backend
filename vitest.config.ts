import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      include: [
        "app/contexts/**/*.service.ts",
        "app/contexts/**/*.repository.ts",
      ],
      exclude: ["app/**/domain/**", "app/**/dto/**"],
    },
    // Run sequentially to keep transactional PostgreSQL tests deterministic.
    fileParallelism: false,
    // Integration tests may need time to start a PostgreSQL-backed environment.
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
