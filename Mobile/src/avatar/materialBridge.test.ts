import { placeholderLook } from "@botto/core/domain";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { StillBridge } from "./materialBridge";
import bundle from "./materialBundle.generated";
import type { MaterialRequest } from "./materialCache";
import { materialCommand, materialSource, parseMaterialMessage } from "./materialPage";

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
  const custom = { ...input, definition: {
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
