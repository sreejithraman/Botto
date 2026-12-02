import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The live check against a disposable pinned engine: `npm run check:live`.
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: {
    include: ["Desktop/tests/engine/**/*.test.ts", "packages/core/tests/engine/**/*.live.ts"],
    environment: "node",
    env: { BOTTO_LIVE_T3: "1" },
    fileParallelism: false,
    reporters: ["verbose"],
  },
});
