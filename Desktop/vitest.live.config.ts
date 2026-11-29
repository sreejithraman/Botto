import { defineConfig } from "vitest/config";

// The live check against a disposable pinned engine: `npm run check:live`.
export default defineConfig({
  test: {
    include: ["tests/engine/**/*.test.ts"],
    environment: "node",
    env: { BOTTO_LIVE_T3: "1" },
    fileParallelism: false,
    reporters: ["verbose"],
  },
});
