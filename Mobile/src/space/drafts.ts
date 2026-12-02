import { Storage } from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

export interface Draft {
  readonly text: string;
  readonly hasValue: boolean;
}

const records = new Map<string, Draft>();
const listeners = new Set<() => void>();
const draftKey = (scope: string, id: string) => JSON.stringify(["space-draft", scope, id]);

function current(key: string): Draft {
  let record = records.get(key);
  if (record) return record;
  let text: string | null = null;
  try { text = Storage.getItemSync(key); } catch {
    // Keep the field usable if local storage is temporarily unavailable.
  }
  record = { text: text ?? "", hasValue: text !== null };
  records.set(key, record);
  return record;
}

function write(key: string, text: string) {
  // An empty saved value is an explicit clear of any imported text.
  try { Storage.setItemSync(key, text); } catch {
    // The new text still belongs to this Space for the current app launch.
  }
  records.set(key, { text, hasValue: true });
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setSpaceDraft(scope: string, id: string, text: string) {
  write(draftKey(scope, id), text);
}

/** The pairing owner supplies only drafts whose Space identity it verified. */
export function seedSpaceDrafts(scope: string, drafts: ReadonlyMap<string, string>) {
  for (const [id, text] of drafts) {
    const key = draftKey(scope, id);
    if (records.get(key)?.hasValue) continue;
    // Leave any existing value, including a clear, in place even when a native
    // read performed by the first render failed.
    try {
      let seeded = "";
      Storage.setItemSync(key, (previous) => {
        seeded = previous ?? text;
        return seeded;
      });
      records.set(key, { text: seeded, hasValue: true });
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
    edit: (update: string | ((current: string) => string)) => {
      write(key, typeof update === "string" ? update : update(current(key).text));
    },
    clear: (accepted: Draft) => {
      if (current(key) === accepted) write(key, "");
    },
  };
}
