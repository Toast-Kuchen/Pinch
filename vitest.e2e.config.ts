import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["e2e/**/*.e2e.ts"], testTimeout: 150_000, hookTimeout: 180_000, pool: "forks", fileParallelism: false, bail: 1, sequence: { concurrent: false } },
});
