import type { BottoEvent } from "../../src/contract/service.ts";
import { expect, test, withFake } from "./fixtures.ts";

test("the window reaches the engine's state, routes and log through the bridge", async ({ app, page }) => {
  const call = (method: string, args: unknown[] = []) =>
    page.evaluate(([name, values]) => window.botto.call(name as never, values as never), [method, args] as const);

  expect(await call("snapshot")).toMatchObject({ ok: true, value: { engine: { state: "running" } } });
  expect(await call("engineLog")).toMatchObject({ ok: true, value: expect.arrayContaining(["T3 Code server is ready."]) });
  expect(await call("refreshEngineRoutes")).toEqual({
    ok: true,
    value: { lan: "http://192.168.1.20:3774", tailscale: "http://100.101.102.103:3774" },
  });

  await page.evaluate(() => {
    const seen: BottoEvent[] = [];
    (window as unknown as { seen: BottoEvent[] }).seen = seen;
    window.botto.onEvent((event) => seen.push(event));
  });
  await withFake(app, (fake) => fake.setEngine("failed", "T3 exited with status 1."));
  await withFake(app, (fake) => fake.appendEngineLog("INFO shutting down"));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { seen: BottoEvent[] }).seen.map((event) => event.type)))
    .toEqual(expect.arrayContaining(["engine", "connection", "engineLog"]));
  expect(await call("snapshot")).toMatchObject({
    ok: true,
    value: { engine: { state: "failed", reason: "T3 exited with status 1." }, connection: { state: "disconnected" } },
  });
  await expect(page.getByRole("alert").getByRole("heading", { name: "Pip couldn’t start" })).toBeVisible();

  expect(await call("setEngineExecutable", [42])).toMatchObject({ ok: false, error: { code: "invalid" } });
  expect(await call("setEngineExecutable", ["/opt/homebrew/bin/t3"])).toEqual({ ok: true });
  expect(await call("snapshot")).toMatchObject({ value: { engine: { executableOverride: "/opt/homebrew/bin/t3" } } });
  expect(await call("startEngine")).toEqual({ ok: true });
  await expect(page.getByRole("main", { name: "Home" })).toBeVisible();
});
