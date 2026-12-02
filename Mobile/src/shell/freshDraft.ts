import type { BottoService, ModelOption } from "@botto/core/contract";
import { useState } from "react";
import type { FreshAttachment } from "./freshAttachments";

export interface FreshDraft {
  readonly name: string;
  readonly text: string;
  readonly model: ModelOption | undefined;
  readonly files: readonly FreshAttachment[];
  readonly pending: "pick" | "start" | undefined;
  readonly created: string | undefined;
  readonly uncertain: boolean;
  readonly error: string | undefined;
}

export const emptyFreshDraft: FreshDraft = {
  name: "", text: "", model: undefined, files: [], pending: undefined,
  created: undefined, uncertain: false, error: undefined,
};

// Keep the draft and its operation lock above the native tab slots. Those slots
// can remount as pins change, even while the user's first message is in flight.
export function useFreshDraft(service: BottoService, scope: string) {
  const makeState = () => ({ service, scope, lock: { held: false }, draft: emptyFreshDraft });
  const [state, setState] = useState(makeState);
  if (state.service !== service || state.scope !== scope) setState(makeState());

  function update(patch: Partial<FreshDraft>) {
    setState((current) => current.lock === state.lock
      ? { ...current, draft: { ...current.draft, ...patch } }
      : current);
  }

  return { draft: state.draft, lock: state.lock, update, reset: () => setState(makeState()) };
}
