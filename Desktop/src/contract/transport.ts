import { bottoServiceMethods, type BottoService, type BottoServiceMethod, unwrap } from "@botto/core/contract";
import type { BottoDesktopBridge } from "./bridge.ts";

type AnyOperation = (...args: readonly unknown[]) => Promise<unknown>;

/** Rebuilds a `BottoService` on the renderer side of the bridge. */
export function createServiceClient(
  bridge: Pick<BottoDesktopBridge, "call" | "onEvent">,
): BottoService {
  const operations: Record<string, AnyOperation> = {};
  for (const method of bottoServiceMethods) {
    operations[method] = async (...args) => unwrap(await bridge.call(method, args as never));
  }
  return {
    ...(operations as unknown as Pick<BottoService, BottoServiceMethod>),
    subscribe: (listener) => bridge.onEvent(listener),
  };
}
