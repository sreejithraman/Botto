import type { ModelRef } from "./model.ts";

export type OneOffModelFailure = "timeout" | "refused" | "malformed" | "providerUnavailable";

export class OneOffModelCallError extends Error {
  constructor(readonly code: OneOffModelFailure) {
    super({
      timeout: "The model took too long to reply.",
      refused: "The model could not complete this request.",
      malformed: "The model returned an unexpected result.",
      providerUnavailable: "The configured model is unavailable.",
    }[code]);
    this.name = "OneOffModelCallError";
  }
}

export interface OneOffModelRequest<T> {
  readonly purpose: string;
  readonly prompt: string;
  readonly output: {
    readonly schema: Readonly<Record<string, unknown>>;
    readonly decode: (value: unknown) => T | undefined;
  };
  readonly model?: ModelRef;
  readonly timeoutMs?: number;
}

/** Each client binds its connection and model context before running a request. */
export interface OneOffModelCalling<Context> {
  run<T>(context: Context, request: OneOffModelRequest<T>): Promise<T>;
}
