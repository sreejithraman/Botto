import type { BottoDesktopBridge } from "../../contract/bridge.ts";

declare global {
  interface Window {
    /** The preload bridge; the renderer's only way to the host. */
    readonly botto: BottoDesktopBridge;
  }
}
