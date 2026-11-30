import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import { resolve } from "node:path";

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
    build: {
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, "src/renderer/index.html"),
          // The avatar gallery: a contact sheet and the layouts the avatar checks compare.
          "avatar-gallery": resolve(import.meta.dirname, "src/renderer/avatar-gallery.html"),
          // The design system's gallery: every token and component, light and dark.
          "ui-gallery": resolve(import.meta.dirname, "src/renderer/ui-gallery.html"),
          // The look picker on the running service, for its checks until the bot page hosts it.
          "look-lab": resolve(import.meta.dirname, "src/renderer/look-lab.html"),
          // The isolated preview window's viewer (ADR 0004): no preload, its own session.
          preview: resolve(import.meta.dirname, "src/renderer/preview.html"),
        },
      },
    },
  },
});
