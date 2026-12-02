import { runtime } from "../runtime.ts";
/**
 * BottoCore's `ProseAutosaver` (Sources/BottoCore/ProseAutosaver.swift) in
 * TypeScript, so Botto Desktop saves personality and memory the way BottoMac
 * and the iPhone do.
 *
 * It saves an edited value a pause after typing stops, one save at a time,
 * keeping only the newest text. A save already underway always finishes; a
 * newer keystroke never cancels it. Each save carries the text the host held
 * when the editor last agreed with it (`expected`), so a host that changed
 * meanwhile refuses the save instead of being overwritten. A failed save keeps
 * its text, so the next edit, retry or close tries it again.
 *
 * Beyond the Swift original, `keepMine` answers a conflict: it takes the host's
 * current text as the new expected text and saves the person's version over it,
 * only when they ask.
 */

export type ProseSaveState =
  | { readonly kind: "idle" }
  | { readonly kind: "pending" }
  | { readonly kind: "saving" }
  | { readonly kind: "saved" }
  /** `error` is what the save threw, such as a `BottoServiceError` with code `conflict`. */
  | { readonly kind: "failed"; readonly message: string; readonly error: unknown };

/** What an editor shows: the text and how its save stands. A new object whenever either changes. */
export interface ProseDraft {
  readonly text: string;
  readonly state: ProseSaveState;
  /** An edit not yet saved, or a save still underway. Quitting waits on, or asks about, these. */
  readonly hasUnsavedEdits: boolean;
}

/** Saves `value` only while the host still holds `expected`. */
export type ProseSave = (value: string, expected: string) => Promise<void>;

/** Each save waits this long after the last keystroke, including an edit typed while a save is underway. */
export const prosePause = 800;

const idle: ProseSaveState = { kind: "idle" };

export class ProseAutosaver {
  private draft: ProseDraft;
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  /** The text the host held when this editor last agreed with it. */
  private saved: string;
  private pending: string | undefined;
  /** The latest pause. Editing, flushing or reloading cancels it, even after it ends. */
  private timer: Pause | undefined;
  private inFlight: Promise<void> | undefined;

  constructor(
    initial: string,
    private readonly save: ProseSave,
    private readonly delay: number = prosePause,
  ) {
    this.saved = initial;
    this.draft = { text: initial, state: idle, hasUnsavedEdits: false };
  }

  get text(): string {
    return this.draft.text;
  }

  get state(): ProseSaveState {
    return this.draft.state;
  }

  get hasUnsavedEdits(): boolean {
    return this.pending !== undefined || this.inFlight !== undefined;
  }

  /** The current text and state, the same object until one of them changes (for `useSyncExternalStore`). */
  readonly snapshot = (): ProseDraft => this.draft;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  edit(value: string): void {
    this.revision += 1;
    this.cancelPause();
    if (value === this.saved && this.inFlight === undefined && this.draft.state.kind !== "failed") {
      this.pending = undefined;
      this.publish(value, this.draft.state.kind === "pending" ? { kind: "saved" } : this.draft.state);
      return;
    }
    this.pending = value;
    this.publish(value, { kind: "pending" });
    const pause: Pause = { cancelled: false };
    pause.handle = runtime.setTimeout(() => void this.commit(pause), this.delay);
    this.timer = pause;
  }

  /** Saves any waiting edit now, for example when the editor closes or the app quits. */
  async flush(): Promise<void> {
    this.cancelPause();
    await this.commit();
  }

  /** The revision a host read must still match to replace the text, or undefined while edits are unsaved. */
  get refreshRevision(): number | undefined {
    return this.hasUnsavedEdits ? undefined : this.revision;
  }

  /** Takes text read from the host, unless the person edited since `observed` was taken. */
  refresh(loaded: string, observed: number | undefined): void {
    if (observed === undefined || observed !== this.refreshRevision) return;
    this.accept(loaded);
  }

  /** Reads the host's text and takes it, dropping unsaved edits, unless the person edits during the read. */
  async reload(read: () => Promise<string>): Promise<void> {
    const observed = this.revision;
    let loaded: string;
    try {
      loaded = await read();
    } catch (error) {
      if (observed === this.revision && this.inFlight === undefined) this.publish(this.draft.text, failure(error));
      return;
    }
    if (observed === this.revision && this.inFlight === undefined) this.accept(loaded);
  }

  /**
   * Answers a conflict by keeping the person's text. Once any save underway
   * ends, the next save expects the text the latest conflict found on the
   * host, so it replaces that text and nothing newer. Without a conflict by
   * then, it only saves what's waiting.
   */
  async keepMine(): Promise<void> {
    this.cancelPause();
    while (this.inFlight !== undefined) await this.inFlight;
    const current = conflictText(this.draft.state);
    if (current !== undefined) {
      this.saved = current;
      this.pending = this.draft.text;
    }
    await this.flush();
  }

  /** Stops a waiting pause; a save underway still finishes. */
  dispose(): void {
    this.cancelPause();
    this.listeners.clear();
  }

  private cancelPause(): void {
    if (this.timer) {
      this.timer.cancelled = true;
      runtime.clearTimeout(this.timer.handle);
    }
    this.timer = undefined;
  }

  private accept(loaded: string): void {
    this.cancelPause();
    this.pending = undefined;
    this.saved = loaded;
    this.revision += 1;
    this.publish(loaded, idle);
  }

  /** `pause` is the pause that ended, when one did; a keystroke typed while it waited replaced it. */
  private async commit(pause?: Pause): Promise<void> {
    while (this.inFlight !== undefined) {
      const writing = this.inFlight;
      await writing;
      if (this.inFlight === writing) this.inFlight = undefined;
    }
    // A keystroke typed while this pause waited for a save started a new pause.
    if (pause?.cancelled) return;
    const value = this.pending;
    if (value === undefined) return;
    this.pending = undefined;
    // A read that started before this save can't replace what it writes.
    this.revision += 1;
    const expected = this.saved;
    const write = (async () => {
      // As the Swift task does, the save starts once it counts as underway.
      await Promise.resolve();
      try {
        await this.save(value, expected);
        this.saved = value;
        if (this.pending === undefined) this.publish(this.draft.text, { kind: "saved" });
      } catch (error) {
        // Keep the text so the next edit or flush retries it.
        if (this.pending === undefined) this.pending = value;
        this.publish(this.draft.text, failure(error));
      }
    })();
    this.inFlight = write;
    this.publish(this.draft.text, { kind: "saving" });
    await write;
    if (this.inFlight === write) this.inFlight = undefined;
    this.publishUnsaved();
  }

  private publishUnsaved(): void {
    if (this.draft.hasUnsavedEdits !== this.hasUnsavedEdits) this.publish(this.draft.text, this.draft.state);
  }

  private publish(text: string, state: ProseSaveState): void {
    const hasUnsavedEdits = this.hasUnsavedEdits;
    const current = this.draft;
    if (current.text === text && current.state === state && current.hasUnsavedEdits === hasUnsavedEdits) return;
    this.draft = { text, state, hasUnsavedEdits };
    for (const listener of this.listeners) listener();
  }
}

interface Pause {
  handle?: ReturnType<typeof runtime.setTimeout>;
  cancelled: boolean;
}

/** The host's text, when the last save failed because the host held something else. */
function conflictText(state: ProseSaveState): string | undefined {
  if (state.kind !== "failed") return undefined;
  const error = state.error as { readonly code?: unknown; readonly currentText?: unknown } | null;
  return error?.code === "conflict" && typeof error.currentText === "string" ? error.currentText : undefined;
}

function failure(error: unknown): ProseSaveState {
  const message = error instanceof Error ? error.message : String(error);
  return { kind: "failed", message, error };
}
