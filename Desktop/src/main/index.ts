import { app, BrowserWindow, dialog, ipcMain, Menu, session } from "electron";
import { homedir } from "node:os";
import { join } from "node:path";

import { ipcChannels, type MenuCommand } from "../contract/bridge.ts";
import { currentPlatform } from "../platform/index.ts";
import { afterLoading } from "./afterLoading.ts";
import { appEntryURL, isAppSchemeURL, registerAppScheme, serveApp } from "./appProtocol.ts";
import { engineLocation } from "./engine/config.ts";
import { stopEngineWhenAppEnds } from "./engine/lifetime.ts";
import { engineSettingsFile } from "./engine/settings.ts";
import { EngineSupervisor } from "./engine/supervisor.ts";
import { exposeBridge } from "./ipc.ts";
import { guardLeaving } from "./leaveGuard.ts";
import { createPreviewHost, hostResolverRules } from "./preview.ts";
import { backgroundLaunchProblem, backgroundVariable, type Presentation, windowPresentation } from "./presentation.ts";
import { showMenuBarItem, unseenStatusItem } from "./menuBar/index.ts";
import { quitTrace } from "./quitTrace.ts";
import { watchForStalledQuit } from "./quitWatchdog.ts";
import { hardenWebContents } from "./security.ts";
import { createService, serviceSettings } from "./serviceHost.ts";
import { fileCopies } from "./share.ts";
import { createMainWindow } from "./window.ts";

// Tests and side-by-side runs keep their own settings and single-instance lock.
const userData = process.env["BOTTO_DESKTOP_USER_DATA"];
// A background launch never shares the person's settings folder, so never their lock either.
const backgroundProblem = backgroundLaunchProblem(process.env, () => app.getPath("userData"));
if (userData && !backgroundProblem) app.setPath("userData", userData);

app.setName("Botto");
registerAppScheme();
// Chromium only resolves the fixed hosts required by the app.
app.commandLine.appendSwitch("host-resolver-rules", hostResolverRules());

// electron-vite sets this only while `npm run dev` serves the renderer.
const devServer = process.env["ELECTRON_RENDERER_URL"];
const entryURL = devServer ?? appEntryURL;
const devOrigin = devServer === undefined ? undefined : new URL(devServer).origin;
const isAppURL = (url: string): boolean =>
  devOrigin === undefined ? isAppSchemeURL(url) : URL.parse(url)?.origin === devOrigin;

if (quitTrace) {
  app.on("window-all-closed", () => quitTrace?.("electron.window-all-closed"));
  app.on("will-quit", () => quitTrace?.("electron.will-quit"));
  app.on("quit", (_event, code) => quitTrace?.("electron.quit", { code }));
  process.on("exit", (code) => quitTrace?.("main.exit", { code }));
}

if (backgroundProblem) {
  console.error(backgroundProblem);
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Before Electron is ready, so a background launch never shows in the Dock.
  void start(windowPresentation(process.env, currentPlatform(), app));
}

async function start(presentation: Presentation): Promise<void> {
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
        settings: engineSettingsFile(app.getPath("userData"), userData ? undefined : platform.previousEngineSettings),
      });
    }
    // Any background launch, on every system, keeps out of the secret store, which can ask the person.
    host = createService(process.env[backgroundVariable] === "1" ? { ...settings, pairingInMemory: true } : settings, engine);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A background launch has nobody to dismiss a modal alert.
    if (presentation.background) console.error(`Botto can't start: ${message}`);
    else dialog.showErrorBox("Botto can't start", message);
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
    presentation,
  });
  const copies = fileCopies({ temp: app.getPath("temp"), platform });
  // Quit and SIGTERM both end in app.exit, which skips will-quit but not the process's exit.
  process.on("exit", () => copies.clear());
  exposeBridge({ service: host.service, preview, platform, copies, isAppURL });
  // Unsaved prose holds Quit and window close until it saves or the person decides.
  guardLeaving({ app, ipcMain, windows: () => BrowserWindow.getAllWindows(), isAppURL });
  const watchQuit = () => watchForStalledQuit(app, host.updateOwnsQuit);
  if (!engine) app.once("will-quit", watchQuit);
  // While the engine stops on the way out, no new window opens.
  const ending = engine ? stopEngineWhenAppEnds(app, engine, host.closeNotifications, watchQuit) : { exiting: false };
  if (engine) {
    let reported = "";
    engine.subscribe((event) => {
      if (event.type !== "engine") return;
      const line = `Engine ${event.engine.state}${event.engine.reason ? `: ${event.engine.reason}` : ""}`;
      if (line !== reported) console.info((reported = line));
    });
    void engine.start();
  }
  let window = createMainWindow(platform, presentation, entryURL);
  // The app menu's commands go to the main window, never a preview, opening one first if none is open.
  const command = (name: MenuCommand) => {
    if (ending.exiting) return;
    if (window.isDestroyed()) window = createMainWindow(platform, presentation, entryURL);
    // A window still loading hears nothing until its renderer runs, so the command waits for it.
    const target = window;
    afterLoading(target.webContents, () => {
      if (!target.isDestroyed()) target.webContents.send(ipcChannels.menuCommand, name);
    });
    presentation.bringForward(target);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate(platform.applicationMenu(app.name, command)));
  // The main window, brought forward, or opened again if it was closed.
  const showMain = () => {
    if (ending.exiting) return;
    if (window.isDestroyed()) window = createMainWindow(platform, presentation, entryURL);
    presentation.bringForward(window);
  };
  app.on("second-instance", showMain);
  if (platform.os === "darwin") {
    // The menu bar item reaches Botto without the Dock. Botto comes forward from it, even hidden.
    const forward = () => presentation.bringAppForward();
    const menuBar = showMenuBarItem(host.service, {
      open: () => {
        showMain();
        forward();
      },
      pairPhone: () => {
        command("pair-phone");
        forward();
      },
      quit: () => app.quit(),
    }, presentation.background ? unseenStatusItem : undefined);
    menuBar.catch((error: unknown) => console.error("The menu bar item didn't start:", error));
    // Once Quit is agreed, nothing in the menu can act, so it goes before the engine stops.
    app.once("will-quit", () => void menuBar.then((remove) => remove(), () => undefined));
  }
  app.on("activate", () => {
    if (ending.exiting) return;
    if (BrowserWindow.getAllWindows().length === 0) window = createMainWindow(platform, presentation, entryURL);
  });
  app.on("window-all-closed", () => {
    if (platform.quitsWithLastWindow) app.quit();
  });
}
