import { BrowserWindow, type BrowserWindowConstructorOptions, net, session, type Session } from "electron";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, relative, resolve, sep } from "node:path";

import type { DesktopOS, PreviewRequest } from "../contract/bridge.ts";
import type { DownloadedFile } from "@botto/core/contract";
import {
  type PreviewDocumentKind,
  type PreviewMeta,
  previewOrigin,
  previewPaths,
  previewScheme,
} from "../contract/preview.ts";
import { BottoServiceError } from "@botto/core/contract";
import { artifactTextPreview, isTextPreview, previewKind, type ArtifactTextPreview } from "@botto/core/presentation";
import type { Presentation } from "./presentation.ts";
import { rendererWebPreferences } from "./window.ts";

/** Shows a file in an isolated preview window (ADR 0004). */
export interface PreviewHost {
  open(request: PreviewRequest): Promise<void>;
}

/** The largest file a preview opens, as for every host file (`DownloadedArtifact.maximumBytes`). */
export const previewByteLimit = 25 * 1024 * 1024;

/**
 * The file's own page: sandboxed to an opaque origin, fetching nothing.
 * Pictures and fonts only from data: and blob:. HTML runs its inline scripts
 * and styles; an SVG drawing runs no script at all.
 */
export function previewContentPolicy(kind: PreviewDocumentKind): string {
  const scripts = kind === "html";
  return [
    scripts ? "sandbox allow-scripts" : "sandbox",
    "default-src 'none'",
    scripts ? "script-src 'unsafe-inline'" : "script-src 'none'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "media-src data: blob:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/** The viewer around the file: the app's own scripts, and nothing but its window's file. */
export const previewViewerPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const pictureTypes: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
};

function invalid(message: string): BottoServiceError {
  return new BottoServiceError({ code: "invalid", message });
}

/**
 * How the window shows a file, and the type it is served as. This is the
 * security decision: only HTML and SVG ever run, and only in the sandbox;
 * anything that isn't a picture, a PDF or readable text is refused.
 */
export function previewDocument(file: DownloadedFile): {
  readonly kind: PreviewDocumentKind;
  readonly contentType: string;
  readonly textPreview?: ArtifactTextPreview;
} {
  if (file.data.byteLength === 0) throw invalid(`${file.name} is empty.`);
  if (file.data.byteLength > previewByteLimit) throw invalid(`${file.name} is too large to preview. Save it to open it.`);
  const extension = extname(file.name).toLowerCase();
  const type = (file.mimeType.split(";", 1)[0] ?? "").trim().toLowerCase();
  if ([".html", ".htm", ".xhtml"].includes(extension) || type === "text/html" || type === "application/xhtml+xml") {
    return { kind: "html", contentType: "text/html; charset=utf-8" };
  }
  if (extension === ".svg" || type === "image/svg+xml") return { kind: "svg", contentType: "image/svg+xml" };
  if (extension === ".pdf" || type === "application/pdf") return { kind: "pdf", contentType: "application/pdf" };
  const picture = Object.values(pictureTypes).includes(type) ? type : pictureTypes[extension];
  if (picture) return { kind: "image", contentType: picture };
  const textType = "text/plain; charset=utf-8";
  const kind = previewKind(file.name, file.mimeType);
  if (isTextPreview(kind) && kind !== "markdown") {
    const textPreview = artifactTextPreview(file.data, file.mimeType, kind);
    if ("text" in textPreview) return { kind: "text", contentType: textType, textPreview };
  } else if (isText(file.data)) {
    return { kind: "text", contentType: textType };
  }
  throw invalid(`Botto can’t preview ${file.name}. Save it to open it in another app.`);
}

function isText(data: Uint8Array): boolean {
  if (data.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hostnames Chromium may resolve anywhere in the app. Chromium resolves
 * `<link rel="dns-prefetch">` hints outside the request pipeline, so CSP,
 * webRequest and the proxy can't stop a preview's page from leaking data
 * through DNS lookups of hostnames it makes up. So the app's Chromium
 * networking resolves no hostname but these. Node's networking, which the T3
 * client uses, is unaffected. Add a host here only if Chromium itself must
 * reach it; a preview can then look up that host, but nothing it chooses.
 */
export const resolvableHosts: readonly string[] = ["localhost", "github.com", "release-assets.githubusercontent.com"];

/** The `host-resolver-rules` switch that refuses every other hostname. Set before the app is ready. */
export function hostResolverRules(hosts: readonly string[] = resolvableHosts): string {
  return ["MAP * ~NOTFOUND", ...hosts.map((host) => `EXCLUDE ${host}`)].join(", ");
}

/** Whether a preview window may load a URL: only its own scheme. Everything else is the network. */
export function isPreviewURL(url: string): boolean {
  return url.startsWith(`${previewOrigin}/`);
}

/** Chromium's own PDF viewer, built into Electron. It draws the PDF and fetches nothing. */
const pdfViewerOrigin = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/";

/** The PDF viewer's own pages and the browser resources it is built from: never the network. */
function pdfViewerURL(url: string): boolean {
  return url.startsWith(pdfViewerOrigin) || url.startsWith("chrome://resources/") || url.startsWith("chrome://theme/");
}

const viewerTypes: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

export interface PreviewHostOptions {
  /** The built renderer, which holds the viewer page and its assets. */
  readonly rendererRoot: string;
  /** While `npm run dev` serves the renderer: the viewer comes from there. */
  readonly devServer?: string | undefined;
  readonly os: DesktopOS;
  readonly windowOptions: BrowserWindowConstructorOptions;
  /** Shows each preview window as the main window shows. */
  readonly presentation: Pick<Presentation, "show">;
}

/**
 * Each preview is a window of its own, in a session of its own that lives only
 * in memory: no preload, the sandbox and context isolation, no permissions, no
 * downloads or dialogs, every network request refused, and nothing served but
 * its viewer, its file's description and its file. Closing it clears the session.
 */
export function createPreviewHost(options: PreviewHostOptions): PreviewHost {
  const root = resolve(options.rendererRoot);

  const viewerAsset = async (pathname: string, search: string): Promise<Response> => {
    if (options.devServer) {
      if (pathname.includes("..") || pathname.startsWith("/@fs")) return notFound();
      // Vite's dev server needs its inline preamble; built apps never do.
      const loaded = await net.fetch(`${options.devServer}${pathname}${search}`).catch(() => undefined);
      if (!loaded?.ok) return notFound();
      const headers = new Headers(loaded.headers);
      headers.set("Content-Security-Policy", previewViewerPolicy.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"));
      return new Response(loaded.body, { status: 200, headers });
    }
    const path = resolve(root, `.${pathname}`);
    const inside = relative(root, path);
    // Checked after resolving, so an encoded `..` can't step outside the viewer's files.
    const allowed = inside === previewPaths.viewer.slice(1) || (inside.startsWith(`assets${sep}`) && !inside.includes(`..`));
    if (!allowed) return notFound();
    const data = await readFile(path).catch(() => undefined);
    if (!data) return notFound();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": viewerTypes[extname(path)] ?? "application/octet-stream",
        "Content-Security-Policy": previewViewerPolicy,
        "X-Content-Type-Options": "nosniff",
      },
    });
  };

  const isolate = async (preview: Session, meta: PreviewMeta, data: Uint8Array | undefined, contentType: string) => {
    preview.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    preview.setPermissionCheckHandler(() => false);
    preview.setDevicePermissionHandler(() => false);
    preview.on("will-download", (event) => event.preventDefault());
    preview.setSpellCheckerEnabled(false);
    // Nothing leaves: requests off the preview scheme are cancelled, and anything that
    // slips past (WebRTC's TCP fallback, prefetches) goes to a proxy that isn't there.
    const allowed = (url: string) => isPreviewURL(url) || (meta.kind === "pdf" && pdfViewerURL(url));
    preview.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !allowed(details.url) }));
    await preview.setProxy({ mode: "fixed_servers", proxyRules: "127.0.0.1:9", proxyBypassRules: "<-loopback>" });
    preview.protocol.handle(previewScheme, async (request) => {
      const url = new URL(request.url);
      if (url.host !== "preview" || request.method !== "GET") return notFound();
      let pathname: string;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return notFound();
      }
      if (pathname === previewPaths.meta) {
        return new Response(JSON.stringify(meta), {
          headers: {
            "Content-Type": "application/json",
            "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          },
        });
      }
      // The file's own name ends its path, so the PDF viewer and Save dialogs show it.
      if (pathname === previewPaths.file || pathname === `${previewPaths.file}/${meta.name}`) {
        if (!data) return notFound();
        return new Response(data.slice(), {
          headers: {
            "Content-Type": contentType,
            "Content-Security-Policy": previewContentPolicy(meta.kind),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        });
      }
      return viewerAsset(pathname, url.search);
    });
  };

  return {
    async open(request) {
      const { kind, contentType, textPreview } = previewDocument(request.file);
      const title = request.title.trim() || request.file.name;
      const meta: PreviewMeta = {
        title,
        name: request.file.name,
        mimeType: request.file.mimeType,
        byteCount: request.file.data.byteLength,
        kind,
        ...(textPreview && { textPreview }),
        os: options.os,
      };
      // No "persist:" prefix: the session lives in memory only.
      const partition = `botto-preview-${randomUUID()}`;
      const preview = session.fromPartition(partition, { cache: false });
      await isolate(preview, meta, textPreview ? undefined : request.file.data, contentType);

      const window = new BrowserWindow({
        title,
        width: kind === "pdf" || kind === "html" ? 980 : 900,
        height: 760,
        minWidth: 420,
        minHeight: 320,
        show: false,
        ...options.windowOptions,
        webPreferences: {
          ...rendererWebPreferences,
          partition,
          spellcheck: false,
          // Chromium's PDF viewer is a plugin; nothing else is.
          plugins: kind === "pdf",
          navigateOnDragDrop: false,
          disableDialogs: true,
          autoplayPolicy: "user-gesture-required",
        },
      });
      const contents = window.webContents;
      contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      // The window shows its viewer; frames show only the file (and, for a PDF, Chromium's viewer).
      const fileURLs = new Set([`${previewOrigin}${previewPaths.file}`, `${previewOrigin}${previewPaths.file}/${encodeURIComponent(request.file.name)}`]);
      contents.on("will-frame-navigate", (event) => {
        const allowed = event.isMainFrame
          ? event.url === `${previewOrigin}${previewPaths.viewer}`
          : fileURLs.has(event.url) || (kind === "pdf" && pdfViewerURL(event.url));
        if (!allowed) event.preventDefault();
      });
      // Its viewer names the window; keep the file's name instead of the page's own <title>.
      window.on("page-title-updated", (event) => event.preventDefault());
      window.once("closed", () => {
        preview.webRequest.onBeforeRequest(null);
        preview.protocol.unhandle(previewScheme);
        void preview.clearStorageData();
        void preview.clearCache();
      });
      window.once("ready-to-show", () => options.presentation.show(window));
      try {
        await window.loadURL(`${previewOrigin}${previewPaths.viewer}`);
      } catch {
        if (!window.isDestroyed()) window.destroy();
        throw new BottoServiceError({ code: "failed", message: "The preview didn’t open." });
      }
    },
  };
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}
