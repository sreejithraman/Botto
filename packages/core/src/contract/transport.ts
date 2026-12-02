import {
  type BottoService,
  BottoServiceError,
  type BottoServiceErrorInfo,
  isBottoServiceMethod,
} from "./service.ts";

type AnyOperation = (...args: readonly unknown[]) => Promise<unknown>;

/** A call's outcome as it crosses IPC. Errors travel as data so their code survives. */
export type ServiceResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: BottoServiceErrorInfo };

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

export function unwrap<T>(result: ServiceResult<T>): T {
  if (result.ok) return result.value;
  throw new BottoServiceError(result.error);
}
