import type { BottoDesktopBridge, ServiceResult } from "./bridge.ts";
import {
  type BottoService,
  BottoServiceError,
  type BottoServiceErrorInfo,
  type BottoServiceMethod,
  bottoServiceMethods,
  isBottoServiceMethod,
} from "./service.ts";

type AnyOperation = (...args: readonly unknown[]) => Promise<unknown>;

/** Runs one call against the service and returns its outcome as data. Used by the main process. */
export async function dispatchServiceCall(
  service: BottoService,
  method: unknown,
  args: unknown,
): Promise<ServiceResult<unknown>> {
  if (!isBottoServiceMethod(method) || !Array.isArray(args)) {
    return { ok: false, error: { code: "invalid", message: "Unknown service call." } };
  }
  try {
    const operation = service[method] as AnyOperation;
    return { ok: true, value: await operation.apply(service, args) };
  } catch (error) {
    return { ok: false, error: toErrorInfo(error) };
  }
}

export function toErrorInfo(error: unknown): BottoServiceErrorInfo {
  if (error instanceof BottoServiceError) return error.toInfo();
  const message = error instanceof Error && error.message ? error.message : "Something went wrong.";
  return { code: "failed", message };
}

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

export function unwrap<T>(result: ServiceResult<T>): T {
  if (result.ok) return result.value;
  throw new BottoServiceError(result.error);
}
