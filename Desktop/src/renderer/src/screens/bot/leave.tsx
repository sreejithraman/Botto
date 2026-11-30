/**
 * Before Botto quits or its window closes, unsaved personality and memory
 * save first. If they can't, Botto stays open and asks, as BottoMac does: keep
 * Botto open, copy the text, try again, or leave without saving.
 *
 * The question has its own small root on the page, outside the shell, so a
 * window-wide problem (the engine down, the connection lost) can't cover or
 * close it, and it works from any place in the app.
 */
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

import type { LeaveReason } from "../../../../contract/bridge.ts";
import { BottoServiceError } from "../../../../contract/service.ts";
import type { ProseSaveState } from "../../../../core/proseAutosaver.ts";
import { Button, Dialog, LinkButton } from "../../../../ui/components/index.ts";
import { botProse, type ProseDrafts, type ProsePart, proseTitle } from "./prose.ts";

let asking: Promise<boolean> | undefined;

/** Answers the main process: true lets the app quit or the window close. */
export function askBeforeLeaving(reason: LeaveReason, botName: () => string): Promise<boolean> {
  // A second Quit, or a close during a quit, gets the same answer.
  asking ??= decide(reason, botName).finally(() => (asking = undefined));
  return asking;
}

async function decide(reason: LeaveReason, botName: () => string): Promise<boolean> {
  // The question is about these drafts, even if another bot's read replaces them meanwhile.
  const drafts = botProse.current();
  if (!drafts || botProse.unsaved(drafts).length === 0) return true;
  await botProse.flush(drafts);
  if (botProse.unsaved(drafts).length === 0) return true;
  return new Promise((resolve) => {
    const host = document.createElement("div");
    host.className = "bot-leave";
    document.body.append(host);
    const root = createRoot(host);
    let answered = false;
    const done = (go: boolean) => {
      // Closing the dialog also reports a close; answer once.
      if (answered) return;
      answered = true;
      queueMicrotask(() => {
        root.unmount();
        host.remove();
      });
      // Kept open: the bot's page is where the text can be saved or copied. Another bot's
      // drafts stay where they are, since opening this bot's page would replace them.
      if (!go && !botProse.orphaned(drafts)) window.location.hash = "/bot";
      resolve(go);
    };
    root.render(<LeaveQuestion reason={reason} botName={botName()} drafts={drafts} onDone={done} />);
  });
}

const isConflict = (state: ProseSaveState) => state.kind === "failed" && BottoServiceError.is(state.error, "conflict");

function useUnsaved(drafts: ProseDrafts): {
  readonly unsaved: readonly { readonly part: ProsePart; readonly text: string; readonly state: ProseSaveState }[];
  readonly orphaned: boolean;
} {
  // Re-render on any change to these drafts, and when the host's bot or the page's drafts change.
  useSyncExternalStore(drafts.soul.subscribe, drafts.soul.snapshot);
  useSyncExternalStore(drafts.memory.subscribe, drafts.memory.snapshot);
  const orphaned = useSyncExternalStore(botProse.subscribe, () => botProse.orphaned(drafts));
  const unsaved = botProse.unsaved(drafts).map((part) => ({ part, text: drafts[part].text, state: drafts[part].state }));
  return { unsaved, orphaned };
}

function LeaveQuestion(props: {
  readonly reason: LeaveReason;
  readonly botName: string;
  readonly drafts: ProseDrafts;
  readonly onDone: (go: boolean) => void;
}): ReactNode {
  const { reason, botName, drafts, onDone } = props;
  const { unsaved, orphaned } = useUnsaved(drafts);
  const [trying, setTrying] = useState(false);
  const [copied, setCopied] = useState<"copied" | "failed">();
  const names = unsaved.map(({ part }) => proseTitle(part, botName));
  const conflicted = unsaved.filter(({ state }) => isConflict(state));
  const reasons = [
    ...new Set(unsaved.flatMap(({ state }) => (state.kind === "failed" && !isConflict(state) && !orphaned ? [state.message] : []))),
  ];
  const leave = reason === "quit" ? "Quit without saving" : "Close without saving";
  // The safe answer has focus, rather than the first control in the dialog.
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);

  const retry = async () => {
    setTrying(true);
    await botProse.flush(drafts);
    setTrying(false);
    if (botProse.unsaved(drafts).length === 0) onDone(true);
  };
  const copy = async () => {
    const text = unsaved.map(({ part, text }) => `${proseTitle(part, botName)}\n\n${text}`).join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <Dialog
      open
      onClose={() => onDone(false)}
      title="Botto couldn’t save your changes"
      actions={
        <>
          <Button ref={keep} variant="soft" onClick={() => onDone(false)}>
            Keep Botto open
          </Button>
          <Button variant="soft" onClick={() => onDone(true)}>
            {leave}
          </Button>
          {conflicted.length === 0 && !orphaned && (
            <Button variant="primary" busy={trying} onClick={() => void retry()}>
              Try again
            </Button>
          )}
        </>
      }
    >
      <p>
        {joinNames(names)} {names.length === 1 ? "hasn’t" : "haven’t"} saved yet.{" "}
        {reasons.length > 0 && <>{reasons.join(" ")} </>}
        {orphaned
          ? names.length === 1
            ? "It was written for a bot that’s no longer connected, so it can’t be saved here. Copy it before you go."
            : "They were written for a bot that’s no longer connected, so they can’t be saved here. Copy them before you go."
          : conflicted.length > 0
          ? `${joinNames(conflicted.map(({ part }) => proseTitle(part, botName)))} changed somewhere else too. Keep Botto open to choose which version to keep.`
          : "Keep Botto open to try again, or copy the text before you go."}
      </p>
      <p>
        <LinkButton onClick={() => void copy()}>Copy the unsaved text</LinkButton>
      </p>
      {copied && (
        <p role="status">
          {copied === "copied"
            ? "Copied. Paste it somewhere safe before you go."
            : orphaned
            ? "Botto couldn’t copy the text. Try copying it again before you go."
            : "Botto couldn’t copy the text. Keep Botto open and copy it from the page."}
        </p>
      )}
    </Dialog>
  );
}

function joinNames(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
