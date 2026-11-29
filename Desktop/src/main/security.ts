import { app, session, type WebContents } from "electron";

/** Permissions a renderer may use. Everything else, camera and location included, is refused. */
const allowedPermissions = new Set(["clipboard-sanitized-write"]);

/**
 * Locks every web contents to the app: no new windows, no navigation away,
 * no webviews, and no permissions beyond clipboard writes.
 */
export function hardenWebContents(isAppURL: (url: string) => boolean): void {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(allowedPermissions.has(permission)),
  );
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowedPermissions.has(permission));
  app.on("web-contents-created", (_event, contents: WebContents) => {
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", (event, url) => {
      if (!isAppURL(url)) event.preventDefault();
    });
    contents.on("will-redirect", (event, url) => {
      if (!isAppURL(url)) event.preventDefault();
    });
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
}
