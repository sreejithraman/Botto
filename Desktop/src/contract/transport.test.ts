import { dispatchServiceCall } from "@botto/core/contract";
import { describe, expect, it } from "vitest";

import { FakeBottoService } from "@botto/core/fake";
import type { BottoDesktopBridge } from "./bridge.ts";
import { type BottoEvent, BottoServiceError, bottoServiceMethods } from "@botto/core/contract";
import { createServiceClient } from "./transport.ts";

/** A bridge that structured-clones every value, as Electron IPC does. */
function loopback(service: FakeBottoService): Pick<BottoDesktopBridge, "call" | "onEvent"> {
  return {
    call: async (method, args) => structuredClone(await dispatchServiceCall(service, method, structuredClone(args))) as never,
    onEvent: (listener) => service.subscribe((event) => listener(structuredClone(event))),
  };
}

describe("service transport", () => {
  it("exposes every operation of the contract", () => {
    const client = createServiceClient(loopback(new FakeBottoService()));
    for (const method of bottoServiceMethods) expect(typeof client[method]).toBe("function");
    expect(new Set(bottoServiceMethods).size).toBe(bottoServiceMethods.length);
  });

  it("returns values and keeps error codes across the bridge", async () => {
    const fake = new FakeBottoService();
    const client = createServiceClient(loopback(fake));
    expect((await client.snapshot()).bot?.name).toBe("Pip");
    fake.failNext("saveSoul", { code: "conflict", message: "Changed elsewhere.", currentText: "# Old" });
    const error = await client.saveSoul("# New", { expected: "# Mine" }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(BottoServiceError);
    expect(error).toMatchObject({ code: "conflict", message: "Changed elsewhere.", currentText: "# Old" });
  });

  it("reads and switches the update channel across the bridge", async () => {
    const service = new FakeBottoService();
    const client = createServiceClient(loopback(service));
    expect(await client.getUpdateChannel()).toBe("stable");
    await client.setUpdateChannel("beta");
    expect(await client.getUpdateChannel()).toBe("beta");
    expect(service.mutationLog()).toEqual([{ method: "setUpdateChannel", args: ["beta"] }]);
    await expect(client.setUpdateChannel("preview" as "beta")).rejects.toMatchObject({ code: "invalid" });
    expect(await client.getUpdateChannel()).toBe("beta");
    service.reset();
    expect(await client.getUpdateChannel()).toBe("stable");
    await client.setEngineExecutable("/opt/t3");
    await expect(client.setEngineExecutable("missing")).rejects.toMatchObject({ code: "invalid" });
    expect((await client.snapshot()).engine.executableOverride).toBe("/opt/t3");
  });

  it("carries bytes both ways", async () => {
    const client = createServiceClient(loopback(new FakeBottoService()));
    const data = new Uint8Array([1, 2, 3]);
    const attachment = await client.uploadAttachment({ spaceId: "thread-main", name: "b.bin", mimeType: "application/octet-stream", data });
    expect(Array.from((await client.downloadAttachment(attachment)).data)).toEqual([1, 2, 3]);
  });

  it("delivers live events until unsubscribed", async () => {
    const fake = new FakeBottoService();
    const client = createServiceClient(loopback(fake));
    const events: BottoEvent[] = [];
    const stop = client.subscribe((event) => events.push(event));
    await client.renameSpace("thread-lisbon", "Porto trip");
    stop();
    await client.renameSpace("thread-lisbon", "Faro trip");
    expect(events).toHaveLength(1);
    expect(events[0]?.type === "spaces" && events[0].spaces.find((space) => space.id === "thread-lisbon")?.title).toBe("Porto trip");
  });

  it("refuses unknown calls and malformed arguments", async () => {
    const fake = new FakeBottoService();
    expect(await dispatchServiceCall(fake, "subscribe", [])).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(await dispatchServiceCall(fake, "constructor", [])).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(await dispatchServiceCall(fake, "snapshot", "not a list")).toMatchObject({ ok: false, error: { code: "invalid" } });
  });

  it("turns unexpected failures into plain failed errors", async () => {
    const fake = new FakeBottoService();
    fake.snapshot = async () => {
      throw new TypeError("boom");
    };
    expect(await dispatchServiceCall(fake, "snapshot", [])).toEqual({ ok: false, error: { code: "failed", message: "boom" } });
  });
});
