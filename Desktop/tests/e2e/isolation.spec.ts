import { expect, test } from "./fixtures.ts";

test("the renderer is isolated and sandboxed", async ({ app, page }) => {
  const preferences = await app.evaluate(({ BrowserWindow }) => {
    // Electron implements this but leaves it out of its types.
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as
      | { getLastWebPreferences(): Record<string, unknown> }
      | undefined;
    const preferences = contents?.getLastWebPreferences();
    return {
      contextIsolation: preferences?.["contextIsolation"],
      sandbox: preferences?.["sandbox"],
      nodeIntegration: preferences?.["nodeIntegration"],
      webviewTag: preferences?.["webviewTag"],
    };
  });
  expect(preferences).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false });

  const globals = await page.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    module: typeof (globalThis as { module?: unknown }).module,
    bridge: Object.keys(window.botto).sort(),
    origin: location.origin,
  }));
  expect(globals).toEqual({
    require: "undefined",
    process: "undefined",
    module: "undefined",
    bridge: ["call", "onEvent", "openExternal", "openFile", "openPreview", "openTerminal", "os", "saveFile"],
    origin: "botto-app://app",
  });
});

test("the renderer runs under a strict Content Security Policy", async ({ app, page }) => {
  const policy = await app.evaluate(async ({ net }) =>
    (await net.fetch("botto-app://app/index.html")).headers.get("content-security-policy"),
  );
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("script-src 'self'");
  expect(policy).toContain("connect-src 'none'");
  expect(policy).not.toContain("unsafe-inline");
  expect(policy).not.toContain("unsafe-eval");

  const blocked = await page.evaluate(async () => {
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => violations.push(event.effectiveDirective));
    const script = document.createElement("script");
    script.textContent = "window.inlineRan = true";
    document.body.append(script);
    const fetched = await fetch("https://example.com/").then(
      () => "fetched",
      () => "refused",
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { inlineRan: (window as { inlineRan?: boolean }).inlineRan === true, fetched, violations: violations.sort() };
  });
  expect(blocked).toEqual({ inlineRan: false, fetched: "refused", violations: ["connect-src", "script-src-elem"] });
});

test("the app scheme serves only the built renderer", async ({ app, page }) => {
  await expect(page).toHaveURL("botto-app://app/index.html");
  const statuses = await app.evaluate(async ({ net }) =>
    Promise.all(
      [
        // An encoded slash survives URL parsing, so this reaches the handler's own guard.
        "botto-app://app/..%2Fmain%2Findex.js",
        "botto-app://app/..%2F..%2Fpackage.json",
        "botto-app://app/%zz",
        "botto-app://other/index.html",
        "botto-app://app/missing.js",
      ].map(
        async (url) => (await net.fetch(url)).status,
      ),
    ),
  );
  expect(statuses).toEqual([404, 404, 404, 404, 404]);
});

test("the window cannot navigate away or open new windows", async ({ app, page }) => {
  const navigated = page.waitForEvent("framenavigated", { timeout: 2_000 }).then(
    (frame) => frame.url(),
    () => null,
  );
  await page.evaluate(() => {
    window.open("https://example.com/");
    location.href = "https://example.com/";
  });
  expect(await navigated).toBeNull();
  expect(page.url()).toBe("botto-app://app/index.html");
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
});

test("host actions refuse unsafe input", async ({ page }) => {
  const results = await page.evaluate(async () => ({
    external: await window.botto.openExternal("file:///etc/passwd"),
    open: await window.botto.openFile({ name: "run.command", mimeType: "text/plain", data: new Uint8Array([1]) }),
    openHTML: await window.botto.openFile({ name: "report.html", mimeType: "text/html", data: new Uint8Array([1]) }),
    preview: await window.botto.openPreview({ title: "x", file: { name: "a.html", mimeType: "text/html", data: new Uint8Array() } }),
    call: await window.botto.call("subscribe" as never, [] as never),
  }));
  expect(results.external).toMatchObject({ ok: false, error: { code: "invalid" } });
  expect(results.open).toMatchObject({ ok: false, error: { code: "invalid" } });
  expect(results.openHTML).toMatchObject({ ok: false, error: { code: "invalid" } });
  expect(results.preview).toMatchObject({ ok: false, error: { code: "unavailable" } });
  expect(results.call).toMatchObject({ ok: false, error: { code: "invalid" } });
});
