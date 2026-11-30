import { net, protocol } from "electron";
import { extname, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { previewScheme } from "../contract/preview.ts";

/** The renderer loads from this privileged scheme, never from file:. */
export const appScheme = "botto-app";
export const appOrigin = `${appScheme}://app`;
export const appEntryURL = `${appOrigin}/index.html`;

/** Whether a URL is on the app scheme. Compares parts, since custom schemes have no URL origin. */
export function isAppSchemeURL(url: string): boolean {
  const parsed = URL.parse(url);
  return parsed !== null && parsed.protocol === `${appScheme}:` && parsed.host === "app";
}

/**
 * The renderer's Content Security Policy. Only the app's own scripts and
 * styles run; nothing is fetched from the network. Screens reach the host
 * only through the preload bridge.
 */
export const rendererContentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Must run before the app is ready. The preview scheme is served only in preview windows' own sessions (preview.ts). */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: appScheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: previewScheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
}

const contentTypes: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
};

/** Serves the built renderer from `root` with the CSP on every response. */
export function serveApp(root: string): void {
  const base = resolve(root);
  protocol.handle(appScheme, async (request) => {
    const url = new URL(request.url);
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const file = resolve(base, `.${pathname}`);
    const inside = relative(base, file);
    if (url.host !== "app" || inside.startsWith("..") || inside.startsWith(sep) || request.method !== "GET") {
      return new Response("Not found", { status: 404 });
    }
    const loaded = await net.fetch(pathToFileURL(file).toString()).catch(() => undefined);
    if (!loaded?.ok) return new Response("Not found", { status: 404 });
    const headers = new Headers({
      "Content-Security-Policy": rendererContentSecurityPolicy,
      "Content-Type": contentTypes[extname(file)] ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    return new Response(loaded.body, { status: 200, headers });
  });
}
