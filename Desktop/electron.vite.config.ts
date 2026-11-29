import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

export default defineConfig({
  main: {
    build: { rolldownOptions: { input: "src/main/index.ts" } },
  },
  preload: {
    build: {
      // Sandboxed preloads must be one CommonJS file with nothing external but electron.
      externalizeDeps: false,
      rolldownOptions: {
        input: "src/preload/index.ts",
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: "src/renderer",
    plugins: [react()],
    build: { modulePreload: { polyfill: false } },
  },
});
