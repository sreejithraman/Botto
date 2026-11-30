import { app, BrowserWindow, dialog, Menu, session } from "electron";
import { homedir } from "node:os";
import { join } from "node:path";

import { currentPlatform } from "../platform/index.ts";
import { appEntryURL, isAppSchemeURL, registerAppScheme, serveApp } from "./appProtocol.ts";
import { engineLocation } from "./engine/config.ts";
import { stopEngineWhenAppEnds } from "./engine/lifetime.ts";
import { engineSettingsFile } from "./engine/settings.ts";
import { EngineSupervisor } from "./engine/supervisor.ts";
import { exposeBridge } from "./ipc.ts";
import { createPreviewHost, hostResolverRules } from "./preview.ts";
import { hardenWebContents } from "./security.ts";
import { createService, serviceSettings } from "./serviceHost.ts";
import { createMainWindow } from "./window.ts";

// Tests and side-by-side runs keep their own settings and single-instance lock.
const userData = process.env["BOTTO_DESKTOP_USER_DATA"];
if (userData) app.setPath("userData", userData);

app.setName("Botto");
registerAppScheme();
// Chromium resolves no hostname but localhost, so previews can't leak through DNS; add any host Chromium's own networking needs (e.g. an update feed) to resolvableHosts in preview.ts.
app.commandLine.appendSwitch("host-resolver-rules", hostResolverRules());

// electron-vite sets this only while `npm run dev` serves the renderer.
const devServer = process.env["ELECTRON_RENDERER_URL"];
const entryURL = devServer ?? appEntryURL;
const devOrigin = devServer === undefined ? undefined : new URL(devServer).origin;
const isAppURL = (url: string): boolean =>
  devOrigin === undefined ? isAppSchemeURL(url) : URL.parse(url)?.origin === devOrigin;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void start();
}

async function start(): Promise<void> {
  await app.whenReady();
  const platform = currentPlatform();
  let host;
  let engine: EngineSupervisor | undefined;
  try {
    const settings = serviceSettings(process.env);
    if (settings.kind === "engine") {
      engine = new EngineSupervisor({
        ...engineLocation(process.env, homedir()),
        platform: platform.engine,
        // Packaged, T3Engine/ sits in the app's Resources; from the repo, `npm run engine:stage` puts it in resources/.
        resources: app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "resources"),
        settings: engineSettingsFile(app.getPath("userData"), userData ? undefined : platform.previousEngineOverride),
      });
    }
    host = createService(settings, engine);
  } catch (error) {
    dialog.showErrorBox("Botto can't start", error instanceof Error ? error.message : String(error));
    app.exit(1);
    return;
  }

  hardenWebContents(isAppURL);
  if (devServer) {
    // Vite's dev server needs inline scripts for hot reload; built apps never do.
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws:",
          ],
        },
      });
    });
  } else {
    serveApp(join(import.meta.dirname, "../renderer"));
  }
  const preview = createPreviewHost({
    rendererRoot: join(import.meta.dirname, "../renderer"),
    devServer,
    os: platform.os,
    windowOptions: platform.windowOptions,
  });
  exposeBridge({ service: host.service, preview, platform, isAppURL });
  // While the engine stops on the way out, no new window opens.
  const ending = engine ? stopEngineWhenAppEnds(app, engine, host.closeNotifications) : { exiting: false };
  if (engine) {
    let reported = "";
    engine.subscribe((event) => {
      if (event.type !== "engine") return;
      const line = `Engine ${event.engine.state}${event.engine.reason ? `: ${event.engine.reason}` : ""}`;
      if (line !== reported) console.info((reported = line));
    });
    void engine.start();
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(platform.applicationMenu(app.name)));

  let window = createMainWindow(platform, entryURL);
  app.on("second-instance", () => {
    if (ending.exiting) return;
    if (window.isDestroyed()) window = createMainWindow(platform, entryURL);
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("activate", () => {
    if (ending.exiting) return;
    if (BrowserWindow.getAllWindows().length === 0) window = createMainWindow(platform, entryURL);
  });
  app.on("window-all-closed", () => {
    if (platform.quitsWithLastWindow) app.quit();
  });
}
