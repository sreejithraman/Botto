import { describe, expect, test } from "vitest";

import { type BottoEvent, type BottoService, BottoServiceError } from "@botto/core/contract";
import { watchPairedPhone } from "@botto/core/pairing";

/** A service whose `hasPairedPhone` reads wait until the test settles them. */
function stubService() {
  const listeners = new Set<(event: BottoEvent) => void>();
  const reads: { resolve: (value: boolean) => void; reject: (error: unknown) => void }[] = [];
  const service = {
    subscribe(listener: (event: BottoEvent) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hasPairedPhone: () => new Promise<boolean>((resolve, reject) => reads.push({ resolve, reject })),
  } as unknown as BottoService;
  const emit = (event: BottoEvent) => listeners.forEach((listener) => listener(event));
  return { service, reads, emit, listeners };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("watchPairedPhone", () => {
  test("says nothing until a read, then what it read", async () => {
    const { service, reads } = stubService();
    const heard: boolean[] = [];
    const watch = watchPairedPhone(service, (paired) => heard.push(paired));
    expect(heard).toEqual([]);
    watch.connected();
    reads[0]!.resolve(true);
    await settle();
    expect(heard).toEqual([true]);
  });

  test("a phone that pairs wins over a read that began before it", async () => {
    const { service, reads, emit } = stubService();
    const heard: boolean[] = [];
    const watch = watchPairedPhone(service, (paired) => heard.push(paired));
    watch.connected();
    emit({ type: "phonePaired", linkId: "link" });
    reads[0]!.resolve(false);
    await settle();
    expect(heard).toEqual([true]);
  });

  test("a failed read offers pairing, unless a phone is already known", async () => {
    const { service, reads, emit } = stubService();
    const heard: boolean[] = [];
    const watch = watchPairedPhone(service, (paired) => heard.push(paired));
    watch.connected();
    reads[0]!.reject(new BottoServiceError({ code: "failed", message: "No" }));
    await settle();
    expect(heard).toEqual([false]);
    emit({ type: "phonePaired", linkId: "link" });
    watch.connected();
    reads[1]!.reject(new BottoServiceError({ code: "failed", message: "No" }));
    await settle();
    expect(heard).toEqual([false, true, true]);
  });

  test("a read cut off by a lost connection says nothing, and the next connection reads again", async () => {
    const { service, reads } = stubService();
    const heard: boolean[] = [];
    const watch = watchPairedPhone(service, (paired) => heard.push(paired));
    const ended = watch.connected();
    reads[0]!.reject(new BottoServiceError({ code: "disconnected", message: "Gone" }));
    ended();
    await settle();
    expect(heard).toEqual([]);
    watch.connected();
    reads[1]!.resolve(false);
    await settle();
    expect(heard).toEqual([false]);
  });

  test("a read that ends after its connection did says nothing", async () => {
    const { service, reads } = stubService();
    const heard: boolean[] = [];
    const watch = watchPairedPhone(service, (paired) => heard.push(paired));
    const ended = watch.connected();
    ended();
    reads[0]!.resolve(true);
    await settle();
    expect(heard).toEqual([]);
  });

  test("stop stops listening", () => {
    const { service, listeners } = stubService();
    watchPairedPhone(service, () => {}).stop();
    expect(listeners.size).toBe(0);
  });
});
