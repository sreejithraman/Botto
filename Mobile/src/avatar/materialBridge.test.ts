import { placeholderLook } from "@botto/core/domain";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { StillBridge } from "./materialBridge";
import bundle from "./materialBundle.generated";
import type { MaterialRequest } from "./materialCache";
import { materialBootstrap, materialCommand, materialSource, parseMaterialMessage } from "./materialPage";

const material: MaterialRequest = {
  definition: placeholderLook.definition!, color: "#ffcc00", texture: "glass", state: "idle", mood: "neutral", pixels: 128,
};

test("uses the pinned material bundle on a local page with a no-network CSP", () => {
  expect(bundle).toBe(readFileSync(resolve(__dirname, "../../../Sources/BottoCore/Resources/OpenBotAvatarMaterial.js"), "utf8"));
  expect(materialSource.baseUrl).toBe("about:blank");
  expect(materialSource.html).toContain('content="default-src \'none\'"');
  expect(materialSource.html).not.toContain("<script");
});

test("custom definitions reach the page as data", () => {
  const { pixels, ...input } = material;
  const custom = { ...input, size: 120, definition: {
    ...input.definition,
    name: 'Quotes " and \' with </script> and a newline\n',
  } };
  const live = jest.fn();
  runInNewContext(materialCommand({ kind: "live", input: custom }), { window: { bottoMaterial: { live } } });
  expect(live).toHaveBeenCalledWith({ input: custom });
  expect(parseMaterialMessage('{"type":"still","id":1,"png":"https://example.com/image"}')).toBeUndefined();
});

afterEach(() => jest.useRealTimers());

test("the render timeout starts at page readiness and a late answer cannot satisfy a new job", async () => {
  jest.useFakeTimers();
  const inject = jest.fn();
  const reload = jest.fn();
  const bridge = new StillBridge();
  const detach = bridge.attach({ inject, reload });
  const first = bridge.draw(material);
  jest.advanceTimersByTime(10_000);
  expect(inject).not.toHaveBeenCalled();

  bridge.receive({ type: "ready" });
  expect(inject).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(2_000);
  await expect(first).resolves.toBeNull();
  expect(reload).toHaveBeenCalledTimes(1);

  const next = bridge.draw(material);
  bridge.receive({ type: "ready" });
  bridge.receive({ type: "still", id: 1, png: "late" });
  bridge.receive({ type: "still", id: 2, png: "current" });
  await expect(next).resolves.toBe("current");

  const remaining = bridge.draw(material);
  detach();
  await expect(remaining).resolves.toBeNull();
});

test("a host that disappears before its page attaches releases the queued render", async () => {
  jest.useFakeTimers();
  const bridge = new StillBridge();
  const abandoned = bridge.draw(material);
  expect(bridge.hasDemand()).toBe(true);
  bridge.close();
  expect(bridge.hasDemand()).toBe(false);
  await expect(abandoned).resolves.toBeNull();
  expect(jest.getTimerCount()).toBe(0);
});

test("the live engine mounts in a centered face with room in the WebView for overflow", () => {
  const host = { style: { cssText: "", width: "", height: "" }, querySelector: () => undefined };
  const body = { style: {}, appendChild: jest.fn() };
  const document = { documentElement: { style: {} }, body, createElement: () => host };
  const mount = jest.fn();
  const window = { ReactNativeWebView: { postMessage: jest.fn() } };
  const context = {
    document, window, requestAnimationFrame: jest.fn(),
    HTMLCanvasElement: class {},
    BottoAvatarMaterial: { mount },
  };
  runInNewContext(materialBootstrap(false).slice(bundle.length), context);
  const { pixels, ...input } = material;
  runInNewContext(materialCommand({ kind: "live", input: { ...input, size: 120 } }), context);
  expect(body.appendChild).toHaveBeenCalledWith(host);
  expect(mount).toHaveBeenCalledWith(host, expect.objectContaining({ texture: "glass" }));
  expect(host.style.width).toBe("120px");
  expect(host.style.height).toBe("120px");
  expect(host.style.cssText).toContain("left:50%;top:50%");
});
