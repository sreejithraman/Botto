import type { Unconfirmed } from "@botto/core/presentation";
import { Storage } from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

interface Draft {
  readonly text: string;
  readonly hasValue: boolean;
  readonly pending?: { readonly send: Unconfirmed; readonly clearOnArrival: boolean };
}

/** A selection in the composer field, valid only while the draft is still `text`. */
export interface DraftCaret {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

const records = new Map<string, Draft>();
const listeners = new Set<() => void>();
const draftKey = (scope: string, id: string) => JSON.stringify(["space-draft", scope, id]);

function decode(value: string | null): Draft {
  if (value === null) return { text: "", hasValue: false };
  try {
    const stored = JSON.parse(value) as (Draft & { version: number }) | null;
    if (stored?.version === 1 && typeof stored.text === "string") {
      const pending = stored.pending;
      const send = pending?.send;
      return {
        text: stored.text,
        hasValue: true,
        pending: send && typeof pending.clearOnArrival === "boolean" && typeof send.text === "string" &&
          Number.isInteger(send.queuedBefore) && Array.isArray(send.attachments) ? pending : undefined,
      };
    }
  } catch {
    // Earlier builds kept the draft as plain text.
  }
  return { text: value, hasValue: true };
}

function encode({ text, pending }: Pick<Draft, "text" | "pending">) {
  return JSON.stringify({ version: 1, text, pending });
}

function current(key: string): Draft {
  let record = records.get(key);
  if (record) return record;
  let text: string | null = null;
  try { text = Storage.getItemSync(key); } catch {
    // Keep the field usable if local storage is temporarily unavailable.
  }
  record = decode(text);
  records.set(key, record);
  return record;
}

function write(key: string, value: Pick<Draft, "text" | "pending">) {
  // An empty saved value is an explicit clear of any imported text.
  try { Storage.setItemSync(key, encode(value)); } catch {
    // The new text still belongs to this Space for the current app launch.
  }
  records.set(key, { ...value, hasValue: true });
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setSpaceDraft(scope: string, id: string, text: string) {
  const key = draftKey(scope, id);
  const { pending } = current(key);
  write(key, { text, pending: pending && { ...pending, clearOnArrival: false } });
}

/** The pairing owner supplies only drafts whose Space identity it verified. */
export function seedSpaceDrafts(scope: string, drafts: ReadonlyMap<string, string>) {
  for (const [id, text] of drafts) {
    const key = draftKey(scope, id);
    if (records.get(key)?.hasValue) continue;
    // Leave any existing value, including a clear, in place even when a native
    // read performed by the first render failed.
    try {
      let seeded = encode({ text });
      Storage.setItemSync(key, (previous) => {
        seeded = previous ?? seeded;
        return seeded;
      });
      records.set(key, decode(seeded));
    } catch {
      // The legacy source stays available for the next launch.
    }
  }
  listeners.forEach((listener) => listener());
}

export function forgetSpaceDrafts(scope: string) {
  const prefix = JSON.stringify(["space-draft", scope]).slice(0, -1) + ",";
  try {
    for (const key of Storage.getAllKeysSync()) {
      if (key.startsWith(prefix)) Storage.removeItemSync(key);
    }
  } finally {
    for (const key of records.keys()) {
      if (key.startsWith(prefix)) records.delete(key);
    }
    listeners.forEach((listener) => listener());
  }
}

export function useSpaceDraft(scope: string, id: string) {
  const key = draftKey(scope, id);
  const draft = useSyncExternalStore(subscribe, () => current(key));
  return {
    draft,
    edit: (text: string) => setSpaceDraft(scope, id, text),
    /** Binds a selection to the draft as stored now, which typing has already updated. */
    caretAt: (range: { start: number; end: number }): DraftCaret => ({ text: current(key).text, start: range.start, end: range.end }),
    /**
     * Inserts at a caret read from this exact text and returns the caret after it.
     * Without one it appends on a new line and returns nothing.
     */
    pasteText: (text: string, caret?: DraftCaret): DraftCaret | undefined => {
      const existing = current(key).text;
      if (caret?.text !== existing || !(caret.start >= 0 && caret.start <= caret.end && caret.end <= existing.length)) {
        setSpaceDraft(scope, id, existing && !/\s$/u.test(existing) ? `${existing}\n${text}` : existing + text);
        return undefined;
      }
      const next = existing.slice(0, caret.start) + text + existing.slice(caret.end);
      setSpaceDraft(scope, id, next);
      const end = caret.start + text.length;
      return { text: next, start: end, end };
    },
    beginSend: (send: Unconfirmed) => {
      const latest = current(key);
      write(key, { text: latest.text, pending: { send, clearOnArrival: latest === draft } });
    },
    finishSend: (send: Unconfirmed, arrived: boolean) => {
      const latest = current(key);
      if (latest.pending?.send !== send) return;
      write(key, { text: arrived && latest.pending.clearOnArrival ? "" : latest.text });
    },
  };
}
