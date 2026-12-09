import type { App, BrowserWindow, BrowserWindowConstructorOptions, MenuItemConstructorOptions } from "electron";

import type { DesktopOS, MenuAnchor, MenuCommand } from "../contract/bridge.ts";
import { darwinPlatform } from "./darwin.ts";
import { otherPlatform } from "./other.ts";

import type { UpdateChannel } from "@botto/core/contract";

export interface UpdatePreferences {
  read(): UpdateChannel;
  write(channel: UpdateChannel): void;
  automaticChecks(): boolean;
}

/**
 * Everything that differs between operating systems. No code outside this
 * folder may branch on the platform, so Windows and Linux builds only add a
 * file here.
 */
export interface DesktopPlatform {
  readonly os: DesktopOS;
  /** Whether closing the last window quits the app. */
  readonly quitsWithLastWindow: boolean;
  /** Extra options for Botto's windows, such as title bar style. */
  readonly windowOptions: BrowserWindowConstructorOptions;
  /** What the main window changes from `windowOptions`, such as where the shell puts the window buttons. */
  readonly mainWindowOptions?: BrowserWindowConstructorOptions;
  /** The menu bar. `command` sends one of the app menu's commands to the window. */
  applicationMenu(appName: string, command: (command: MenuCommand) => void): MenuItemConstructorOptions[];
  /** Opens the system terminal app. */
  openTerminal(): Promise<void>;
  /**
   * Whether the system's secret store can hold the local pairing without asking.
   * When it can't, the pairing stays in memory and the app pairs again next launch.
   */
  hasSecretStore(): boolean;
  /** Reads a notification relay from the platform's existing app preferences, when supported. */
  notificationRelay?(): string;
  /** BottoMac's engine preferences, read during handoff. */
  previousEngineSettings?(): { readonly executableOverride: string; readonly pairingTunnel: string };
  /** Marks a file Botto wrote as downloaded, so the system and the apps that open it treat it as untrusted. */
  markDownloaded(path: string): Promise<void>;
  /** Offers the system's share menu for a file, at `at` in the window or at the pointer, where the system has one. */
  shareFile?(window: BrowserWindow, path: string, at?: MenuAnchor): void;
  updatePreferences?(version: string, isolatedUserData?: string): UpdatePreferences;
  /**
   * How a background launch (`BOTTO_DESKTOP_BACKGROUND=1`: tests and agents'
   * proof runs) stays out of the person's way. Without it, the flag changes nothing.
   */
  readonly background?: BackgroundPresentation;
  readonly engine: EnginePlatform;
}

/** What a background launch may do to a window. */
export type BackgroundWindow = Pick<BrowserWindow, "showInactive" | "setOpacity" | "setIgnoreMouseEvents">;

export interface BackgroundPresentation {
  /** Before the first window: the app never becomes active and stays out of the Dock. */
  start(app: Pick<App, "setActivationPolicy">): void;
  /** Shows a window that draws and takes the test driver's input, without focus and unseen. */
  show(window: BackgroundWindow): void;
}

/** Where the local engine comes from and which network routes reach it. */
export interface EnginePlatform {
  /** Whether the bundled engine runs on this computer. The pinned archive is Apple Silicon macOS only. */
  readonly runsBundledEngine: boolean;
  /** Directories searched for `t3` and `tailscale` after the PATH entries. */
  readonly searchDirectories: readonly string[];
  /** Whether a network interface can carry the LAN route. */
  isLANInterface(name: string): boolean;
  /** The interface whose address wins the LAN route, when it has one. */
  readonly preferredLANInterface?: string;
  /** The process listening on a TCP port, when the system can say. */
  findPortListener?(port: number): Promise<PortListener | undefined>;
  /** A running process by ID, as `findPortListener` describes one, or undefined once it has gone. */
  describeProcess?(pid: number): Promise<PortListener | undefined>;
}

/** A process that listens on a port, as the system reports it. */
export interface PortListener {
  readonly pid: number;
  readonly ppid: number;
  /** Its process group. */
  readonly pgid: number;
  readonly uid: number;
  /** When it started, as the system says; with the pid, it tells this process from a later one. */
  readonly started: string;
  /** The executable's path. */
  readonly executable: string;
  /** Its command line, arguments joined by spaces. */
  readonly args: string;
}

export function currentPlatform(os: NodeJS.Platform = process.platform): DesktopPlatform {
  return os === "darwin" ? darwinPlatform : otherPlatform(os === "win32" ? "win32" : "linux");
}
