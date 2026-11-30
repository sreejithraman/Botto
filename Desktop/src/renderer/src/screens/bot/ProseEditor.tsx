/**
 * A calm prose editor over one brain file. Every edit saves itself a moment
 * after typing stops; there is no Save button (BottoMac's MacProseEditor).
 *
 * When the text changed somewhere else meanwhile, nothing is overwritten: the
 * person's version stays in the editor and the other version shows under it,
 * until they keep theirs, take the other, or edit on.
 */
import { type ReactNode, useId, useState, useSyncExternalStore } from "react";

import { BottoServiceError } from "../../../../contract/service.ts";
import type { ProseAutosaver, ProseSaveState } from "../../../../core/proseAutosaver.ts";
import { Button, cx } from "../../../../ui/components/index.ts";

export interface ProseEditorProps {
  readonly title: string;
  readonly blurb: string;
  readonly draft: ProseAutosaver;
  /** Reads the text the host holds now, for "Use the saved version". */
  readonly read: () => Promise<string>;
  readonly placeholder?: string;
}

export function ProseEditor(props: ProseEditorProps): ReactNode {
  const { title, blurb, draft, read, placeholder } = props;
  const { text, state } = useSyncExternalStore(draft.subscribe, draft.snapshot);
  const ids = { heading: useId(), blurb: useId(), status: useId() };
  const conflict = conflictOf(state);
  const [working, setWorking] = useState<"retry" | "reload" | "keep">();
  const run = (what: "retry" | "reload" | "keep", action: () => Promise<void>) => {
    setWorking(what);
    void action().finally(() => setWorking(undefined));
  };

  return (
    <section className="bot-section" aria-labelledby={ids.heading}>
      <h2 id={ids.heading} className="bot-section__title">
        {title}
      </h2>
      <p id={ids.blurb} className="bot-section__blurb">
        {blurb}
      </p>
      <div className={cx("bot-prose", state.kind === "failed" && "is-failed")}>
        <textarea
          className="bot-prose__text"
          aria-labelledby={ids.heading}
          aria-describedby={`${ids.blurb} ${ids.status}`}
          aria-invalid={state.kind === "failed" || undefined}
          value={text}
          placeholder={placeholder}
          spellCheck
          onChange={(event) => draft.edit(event.target.value)}
        />
        <p id={ids.status} className={cx("bot-prose__status", `is-${state.kind}`)} role="status">
          {statusWords(state, conflict !== undefined)}
        </p>
      </div>
      {conflict !== undefined ? (
        <div className="bot-conflict" role="group" aria-label={`The other version of ${title}`}>
          <p className="bot-conflict__lead">
            This changed somewhere else while you were editing. Yours is kept above, and nothing has been overwritten.
            Choose which to keep.
          </p>
          <h3 className="bot-conflict__heading">The other version</h3>
          <div className="bot-conflict__theirs" tabIndex={0} aria-label="The other version's text">
            {conflict || <span className="bot-conflict__empty">Empty</span>}
          </div>
          <div className="bot-conflict__actions">
            <Button variant="soft" busy={working === "reload"} disabled={working !== undefined} onClick={() => run("reload", () => draft.reload(async () => conflict))}>
              Use the other version
            </Button>
            <Button variant="primary" busy={working === "keep"} disabled={working !== undefined} onClick={() => run("keep", () => draft.keepMine(conflict))}>
              Keep mine
            </Button>
          </div>
        </div>
      ) : (
        state.kind === "failed" && (
          <div className="bot-prose__fix">
            <Button variant="soft" size="small" busy={working === "retry"} disabled={working !== undefined} onClick={() => run("retry", () => draft.flush())}>
              Try again
            </Button>
            <Button variant="ghost" size="small" busy={working === "reload"} disabled={working !== undefined} onClick={() => run("reload", () => draft.reload(read))}>
              Use the saved version
            </Button>
          </div>
        )
      )}
    </section>
  );
}

/** The host's text, when the last save found it changed. */
function conflictOf(state: ProseSaveState): string | undefined {
  if (state.kind !== "failed" || !BottoServiceError.is(state.error, "conflict")) return undefined;
  return state.error.currentText ?? "";
}

function statusWords(state: ProseSaveState, conflict: boolean): string {
  switch (state.kind) {
    case "idle":
      return "Changes save as you type.";
    case "pending":
    case "saving":
      return "Saving…";
    case "saved":
      return "Saved";
    case "failed":
      return conflict ? "Not saved: this changed somewhere else." : `Couldn’t save yet: ${state.message}`;
  }
}
