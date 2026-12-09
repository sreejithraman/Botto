// Rich replies and file previews on the fake (W11): Markdown with code, file
// cards, and every preview kind in its isolated window (ADR 0004), light and dark.
import type { ElectronApplication, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test, withFake } from "./fixtures.ts";

test.use({ fakeSeed: "rich" });

const schemes = ["light", "dark"] as const;

async function openKitchen(page: Page) {
  await page.getByRole("button", { name: "Kitchen redo" }).first().click();
  const room = page.getByRole("main", { name: "Kitchen redo" });
  await expect(room.getByRole("list", { name: "Messages" })).toBeVisible();
  return room;
}

/** One message in the conversation, by position. */
function message(room: ReturnType<Page["getByRole"]>, index: number) {
  return room.getByRole("list", { name: "Messages" }).locator(":scope > li").nth(index);
}

async function inBothSchemes(page: Page, action: (scheme: (typeof schemes)[number]) => Promise<void>) {
  for (const scheme of schemes) {
    await page.emulateMedia({ colorScheme: scheme });
    await action(scheme);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Opens the preview a click starts and returns its window. */
async function previewFrom(app: ElectronApplication, click: () => Promise<void>): Promise<Page> {
  const opened = app.waitForEvent("window");
  await click();
  const preview = await opened;
  await preview.waitForLoadState("domcontentloaded");
  await expect(preview.locator(".viewer__head h1")).toBeVisible();
  return preview;
}

test("a Markdown reply reads as prose, a table and highlighted code", async ({ page }, testInfo) => {
  const room = await openKitchen(page);
  const reply = message(room, 1);
  await expect(reply.getByRole("heading", { name: "Countertops, side by side" })).toBeVisible();
  await expect(reply.getByRole("table")).toContainText("Butcher block oak");
  const code = reply.getByRole("figure").filter({ hasText: "Python" });
  await expect(code.locator(".hljs-keyword").first()).toHaveText("def");
  await expect(code.getByRole("button", { name: "Copy Python" })).toBeVisible();
  // The paths stay out of the prose: named files are chips, delivered ones are cards.
  await expect(reply).not.toContainText("MEDIA:");
  await expect(reply.locator(".rich-reply__prose").getByRole("button", { name: "Preview countertops.md" })).toBeVisible();
  await inBothSchemes(page, async (scheme) => {
    await reply.getByRole("heading", { name: "Countertops, side by side" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`reply-markdown-${scheme}.png`), animations: "disabled" });
  });
});

test("a reply's files show as cards that preview each kind", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const room = await openKitchen(page);
  const cards = room.getByRole("list", { name: "Files in this reply" });
  await expect(cards.getByRole("button", { name: /^Preview / })).toHaveText([/kitchen-layout\.png/, /quote-totals\.csv/, /totals\.py/, /countertops\.md/, /countertop-samples\.pdf/]);
  await cards.scrollIntoViewIfNeeded();
  await inBothSchemes(page, async (scheme) => {
    await page.screenshot({ path: testInfo.outputPath(`reply-files-${scheme}.png`), animations: "disabled" });
  });

  const kinds: [string, (preview: Page) => Promise<void>][] = [
    ["kitchen-layout.png", async (preview) => expect(preview.getByRole("img", { name: "kitchen-layout.png" })).toBeVisible()],
    [
      "countertop-samples.pdf",
      // Chromium's own viewer draws it: its frame loads inside the file's frame.
      async (preview) =>
        expect.poll(() => preview.frames().some((frame) => frame.url().startsWith("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/"))).toBe(true),
    ],
    ["quote-totals.csv", async (preview) => expect(preview.getByRole("table")).toContainText("Laminate")],
    ["totals.py", async (preview) => expect(preview.locator(".viewer__code .hljs-keyword").first()).toHaveText("def")],
    ["countertops.md", async (preview) => expect(preview.getByRole("heading", { name: "Countertops", exact: true }).last()).toBeVisible()],
  ];
  for (const [name, check] of kinds) {
    const preview = await previewFrom(app, () => cards.getByRole("button", { name: `Preview ${name}` }).click());
    await expect(preview).toHaveTitle(name);
    await check(preview);
    await inBothSchemes(preview, async (scheme) => {
      await preview.waitForTimeout(name.endsWith(".pdf") ? 1_500 : 100);
      await preview.screenshot({ path: testInfo.outputPath(`preview-${name.replace(/\W+/gu, "-")}-${scheme}.png`) });
    });
    await preview.close();
  }
});

test("a wide text preview scrolls inside the rounded card", async ({ app, page }, testInfo) => {
  const room = await openKitchen(page);
  await withFake(app, async (fake) => {
    const { selectedSpaceId } = await fake.snapshot();
    if (!selectedSpaceId) throw new Error("The test Space did not open.");
    const file = await fake.uploadAttachment({
      spaceId: selectedSpaceId,
      name: "wide.log",
      mimeType: "text/plain",
      data: new TextEncoder().encode("Start of the log\n" + "Garden note ".repeat(8_000)),
    });
    fake.receiveReply(selectedSpaceId, `@file:${file.path}`);
  });
  const preview = await previewFrom(app, () => room.getByRole("button", { name: "Preview wide.log" }).click());
  const card = preview.locator(".viewer__source");
  const scroll = card.getByRole("region");
  await expect(card).toHaveCSS("overflow", "hidden");
  await expect(scroll).toHaveCSS("overflow", "auto");
  await scroll.hover();
  await preview.mouse.wheel(300, 0);
  await expect.poll(() => scroll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await preview.screenshot({ path: testInfo.outputPath("wide-text-scrollbar.png"), animations: "disabled" });
  await preview.close();
});

test("HTML runs in the isolated preview, from a file and from a fence", { tag: ["@packaged-preview", "@macos"] }, async ({ app, page }, testInfo) => {
  const room = await openKitchen(page);
  const reply = message(room, 3);
  const board = await previewFrom(app, () => reply.getByRole("button", { name: "Preview mood-board.html" }).click());
  const device = process.platform === "darwin" ? "Mac" : "computer";
  await expect(board.locator(".viewer__note")).toContainText(`can’t reach the internet or your ${device}`);
  const frame = board.frameLocator("iframe.viewer__frame");
  const oak = frame.getByRole("button", { name: "Oak island" });
  // The preview script sets aria-pressed when it attaches the click handler.
  await expect(oak).toHaveAttribute("aria-pressed", "false");
  const pick = frame.locator("#pick");
  // Verify pointer input reaches the frame without starting the button's hover transition.
  await pick.hover();
  await expect(pick.and(frame.locator(":hover"))).toBeVisible();
  await oak.click();
  await expect(pick).toHaveText("You picked: Oak island.");
  await inBothSchemes(board, async (scheme) => {
    await board.screenshot({ path: testInfo.outputPath(`preview-html-${scheme}.png`) });
  });
  await board.close();

  const drawing = reply.getByRole("region", { name: /^Drawing/u });
  await drawing.getByRole("button", { name: "Source" }).click();
  await expect(drawing.getByRole("figure")).toContainText("<svg");
  await inBothSchemes(page, async (scheme) => {
    await drawing.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`reply-fences-${scheme}.png`), animations: "disabled" });
  });
  const svg = await previewFrom(app, () => drawing.getByRole("button", { name: "Open preview" }).click());
  await expect(svg.frameLocator("iframe.viewer__frame").locator("svg")).toBeVisible();
  await inBothSchemes(svg, async (scheme) => {
    await svg.screenshot({ path: testInfo.outputPath(`preview-svg-${scheme}.png`) });
  });
});

/** A local server that counts every request it gets, standing in for the internet. */
async function listening(): Promise<{ readonly port: number; readonly requests: string[]; readonly close: () => Promise<void> }> {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.end("reached");
  });
  server.on("upgrade", (request, socket) => {
    requests.push(`upgrade ${request.url ?? ""}`);
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { port, requests, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

/** A page that tries to reach the network and the host, and writes down what happened. */
const probe = (port: number) => `<!doctype html><title>Probe</title><pre id="results">running</pre>
<img src="http://127.0.0.1:${port}/markup-image">
<link rel="stylesheet" href="http://127.0.0.1:${port}/markup-style">
<script>
const origin = "http://127.0.0.1:${port}";
const attempt = async (work) => { try { return (await work()) ?? "reached"; } catch { return "refused"; } };
(async () => {
  const results = {
    fetch: await attempt(async () => { await fetch(origin + "/fetch"); }),
    xhr: await attempt(() => new Promise((resolve, reject) => { const x = new XMLHttpRequest(); x.onload = () => resolve("reached"); x.onerror = reject; x.open("GET", origin + "/xhr"); x.send(); })),
    image: await new Promise((resolve) => { const i = new Image(); i.onload = () => resolve("reached"); i.onerror = () => resolve("refused"); i.src = origin + "/image"; }),
    socket: await attempt(() => new Promise((resolve, reject) => { const s = new WebSocket("ws://127.0.0.1:${port}/socket"); s.onopen = () => resolve("reached"); s.onerror = reject; })),
    // sendBeacon only queues; whether it went out shows in the server's count.
    beacon: await attempt(async () => { navigator.sendBeacon(origin + "/beacon", "x"); return "sent"; }),
    appScheme: await attempt(async () => { await fetch("botto-app://app/index.html"); }),
    bridge: typeof window.botto === "undefined" ? "refused" : "reached",
    node: typeof require === "undefined" && typeof process === "undefined" ? "refused" : "reached",
    parentBridge: await attempt(async () => (parent.botto === undefined ? "refused" : "reached")),
    parentPage: await attempt(async () => parent.document.title),
    topNavigation: await attempt(async () => { top.location.href = "botto-app://app/index.html"; }),
    popup: await attempt(async () => (window.open(origin + "/popup") === null ? "refused" : "reached")),
    storage: await attempt(async () => { localStorage.setItem("x", "1"); }),
  };
  document.getElementById("results").textContent = JSON.stringify(results);
})();
</script>`;

test("an HTML preview can't reach the network or the host", { tag: "@packaged-preview" }, async ({ app, page }) => {
  const server = await listening();
  try {
    const preview = await previewFrom(app, async () => {
      const result = await page.evaluate(
        async (html) => window.botto.openPreview({ title: "Probe", file: { name: "probe.html", mimeType: "text/html", data: new TextEncoder().encode(html) } }),
        probe(server.port),
      );
      expect(result).toEqual({ ok: true, value: undefined });
    });
    const frame = preview.frameLocator("iframe.viewer__frame");
    await expect(frame.locator("#results")).not.toHaveText("running");
    const results = JSON.parse((await frame.locator("#results").textContent()) ?? "{}") as Record<string, string>;
    expect(results).toEqual({
      fetch: "refused",
      xhr: "refused",
      image: "refused",
      socket: "refused",
      beacon: "sent",
      appScheme: "refused",
      bridge: "refused",
      node: "refused",
      parentBridge: "refused",
      parentPage: "refused",
      topNavigation: "refused",
      popup: "refused",
      storage: "refused",
    });

    // The window itself has no bridge, no preload and a session of its own, in memory.
    expect(await preview.evaluate(() => typeof (window as { botto?: unknown }).botto)).toBe("undefined");
    const preferences = await app.evaluate(({ BrowserWindow, session }) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("botto-preview:"));
      if (!window) return undefined;
      const contents = window.webContents as typeof window.webContents & {
        getLastWebPreferences(): { preload?: string; sandbox?: boolean; contextIsolation?: boolean; nodeIntegration?: boolean } | null;
      };
      const last = contents.getLastWebPreferences();
      return {
        preload: last?.preload ?? null,
        sandbox: last?.sandbox,
        contextIsolation: last?.contextIsolation,
        nodeIntegration: last?.nodeIntegration,
        ownSession: contents.session !== session.defaultSession,
        persistent: contents.session.isPersistent(),
        sessionPreloads: contents.session.getPreloadScripts().length,
      };
    });
    expect(preferences).toEqual({
      preload: null,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      ownSession: true,
      persistent: false,
      sessionPreloads: 0,
    });

    // The page navigating itself away, or to the window's own description, goes nowhere.
    const file = preview.frames().find((candidate) => candidate.url().startsWith("botto-preview://preview/file"));
    expect(file).toBeDefined();
    // The page can't move its frame to the viewer, its description, or the web.
    for (const target of ["botto-preview://preview/meta.json", "botto-preview://preview/preview.html"]) {
      await file!.evaluate((url) => {
        location.href = url;
      }, target);
      await preview.waitForTimeout(200);
      expect(file!.url()).toBe("botto-preview://preview/file");
    }
    await file!.evaluate((url) => {
      location.href = url;
    }, `http://127.0.0.1:${server.port}/navigate`);
    await preview.waitForTimeout(200);
    // A refused web navigation leaves Chromium's error page, never the web page.
    expect(["botto-preview://preview/file", "chrome-error://chromewebdata/"]).toContain(file!.url());

    // The viewer serves only its own page and assets: encoded steps out are refused.
    const statuses = await preview.evaluate(async () =>
      Promise.all(["assets/..%2findex.html", "..%2fmain%2findex.js", "index.html", "ui-gallery.html"].map(async (path) => (await fetch(path)).status)),
    );
    expect(statuses).toEqual([404, 404, 404, 404]);

    // With CSP out of the way, the session's own guard still refuses the network.
    const cdp = await preview.context().newCDPSession(preview);
    await cdp.send("Page.setBypassCSP", { enabled: true });
    await preview.reload();
    await expect(preview.locator(".viewer__head h1")).toBeVisible();
    const guarded = await preview.evaluate(async (port) => {
      try {
        await fetch(`http://127.0.0.1:${port}/past-csp`);
        return "reached";
      } catch {
        return "refused";
      }
    }, server.port);
    expect(guarded).toBe("refused");

    // Nothing reached the server: not the markup, fetch, XHR, image, socket, beacon, popup or navigation.
    await preview.waitForTimeout(1_000);
    expect(server.requests).toEqual([]);
    expect(app.windows().filter((window) => window.url().startsWith("http"))).toEqual([]);
  } finally {
    await server.close();
  }
});

test("Chromium only resolves the named hosts needed for local services and release updates", async ({ app }) => {
  // Chromium looks up `<link rel="dns-prefetch">` hosts outside the request pipeline;
  // the app's resolver rules must refuse hostnames chosen by a preview.
  const resolved = await app.evaluate(async ({ app: electronApp, session }) => {
    await electronApp.whenReady();
    const probe = session.fromPartition("dns-probe", { cache: false });
    const attempt = async (host: string) =>
      probe.resolveHost(host).then(
        () => "resolved",
        (error: unknown) => String(error),
      );
    return {
      rules: electronApp.commandLine.getSwitchValue("host-resolver-rules"),
      example: await attempt("example.com"),
      made: await attempt("w11-leak-probe.example.org"),
      otherAssetHost: await attempt("unlisted.release-assets.githubusercontent.com"),
      localhost: await attempt("localhost"),
    };
  });
  expect(resolved.rules).toBe("MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE github.com, EXCLUDE release-assets.githubusercontent.com");
  expect(resolved.otherAssetHost).toMatch(/ERR_NAME_NOT_RESOLVED/u);
  expect(resolved.example).toMatch(/ERR_NAME_NOT_RESOLVED/u);
  expect(resolved.made).toMatch(/ERR_NAME_NOT_RESOLVED/u);
  expect(resolved.localhost).toBe("resolved");
});

test("the updater can resolve both hosts in the public release download", async ({ app }) => {
  test.skip(process.env["BOTTO_VERIFY_UPDATE_DNS"] !== "1", "Requires DNS for the public release hosts");
  const addresses = await app.evaluate(async ({ session }) => {
    const updater = session.fromPartition("electron-updater", { cache: false });
    const hosts = ["github.com", "release-assets.githubusercontent.com"];
    return Promise.all(hosts.map(async (host) => (await updater.resolveHost(host)).endpoints.length));
  });
  expect(addresses).toHaveLength(2);
  for (const count of addresses) expect(count).toBeGreaterThan(0);
});

test("previews refuse files they can't show safely", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const open = (name: string, mimeType: string, data: number[]) =>
      window.botto.openPreview({ title: name, file: { name, mimeType, data: new Uint8Array(data) } });
    return {
      empty: await open("empty.txt", "text/plain", []),
      binary: await open("archive.zip", "application/zip", [0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]),
      disguised: await open("notes.txt", "text/plain", [0xff, 0xfe, 0x00]),
    };
  });
  for (const result of Object.values(results)) expect(result).toMatchObject({ ok: false, error: { code: "invalid" } });
});

test("files open from the keyboard, a failed download says so with one fix, and Save writes the file", { tag: "@reduce-motion-on-linux" }, async ({ app, page }, testInfo) => {
  const room = await openKitchen(page);
  const cards = room.getByRole("list", { name: "Files in this reply" });
  await expect(cards).toMatchAriaSnapshot(`
    - list "Files in this reply":
      - listitem:
        - button "Preview kitchen-layout.png"
        - button "More for kitchen-layout.png"
      - listitem:
        - button "Preview quote-totals.csv"
        - button "More for quote-totals.csv"
      - listitem:
        - button "Preview totals.py"
        - button "More for totals.py"
      - listitem:
        - button "Preview countertops.md"
        - button "More for countertops.md"
      - listitem:
        - button "Preview countertop-samples.pdf"
        - button "More for countertop-samples.pdf"
  `);

  // Enter opens the preview; Escape closes it.
  const layout = cards.getByRole("button", { name: "Preview kitchen-layout.png" });
  await layout.focus();
  const preview = await previewFrom(app, () => page.keyboard.press("Enter"));
  // The window closes while the key is still being delivered.
  await Promise.all([preview.waitForEvent("close"), preview.keyboard.press("Escape").catch(() => undefined)]);

  // A download that fails says what happened and offers Try again; nothing retries on its own.
  await withFake(app, (fake) => fake.failNext("downloadAttachment", { code: "notFound", message: "That file is gone." }));
  await layout.click();
  const failure = room.getByRole("alert");
  await expect(failure).toHaveText("kitchen-layout.png didn’t open. That file is gone. Try again");
  await page.screenshot({ path: testInfo.outputPath("reply-file-failed.png"), animations: "disabled" });
  const retried = await previewFrom(app, () => failure.getByRole("button", { name: "Try again" }).click());
  await expect(failure).toBeHidden();
  await retried.close();

  // Save asks where, writes the exact bytes and says so.
  const target = testInfo.outputPath("saved-totals.csv");
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog;
  }, target);
  await cards.getByRole("button", { name: "More for quote-totals.csv" }).click();
  await page.getByRole("menuitem", { name: "Save…" }).click();
  await expect(page.getByText("Saved quote-totals.csv")).toBeVisible();
  expect(readFileSync(target, "utf8")).toContain("Quartz,Oak,$4098");
});
