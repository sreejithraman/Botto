/**
 * Before Botto quits, its window closes or the engine restarts, unsaved
 * personality and memory save first. If they can't, Botto asks, as BottoMac
 * does for quitting: keep Botto open (or don't restart), copy the text, try
 * again, or go on without saving.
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

/** What would stop this window's prose from saving: quitting, closing the window, or restarting the engine. */
export type Leaving = LeaveReason | "restart";

let asking: { readonly reason: Leaving; readonly answer: Promise<boolean> } | undefined;

/** True lets the app quit, the window close, or the engine restart. */
export function askBeforeLeaving(reason: Leaving, botName: () => string): Promise<boolean> {
  const open = asking;
  if (open) {
    // A second Quit, or a close during a quit, gets the same answer.
    if (open.reason !== "restart" && reason !== "restart") return open.answer;
    // A Quit or close while Restart saves or asks waits for that, then asks for itself.
    if (open.reason === "restart" && reason !== "restart") return open.answer.then(() => askBeforeLeaving(reason, botName));
    // Restart while another question is open doesn't restart; the person answers that one first.
    return Promise.resolve(false);
  }
  const answer = decide(reason, botName).finally(() => (asking = undefined));
  asking = { reason, answer };
  return answer;
}

async function decide(reason: Leaving, botName: () => string): Promise<boolean> {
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
      // Kept open, or not restarted: the bot's page is where the text can be saved or copied. Another bot's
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

/** The question's words for each way of leaving. */
function wordsFor(reason: Leaving, botName: string) {
  if (reason === "restart") {
    return {
      keep: "Don’t restart",
      leave: "Restart anyway",
      next: `Try again, or restart anyway and save it from ${botName}’s page afterwards.`,
      conflict: (names: string) =>
        `${names} changed somewhere else too. Choose which version to keep on ${botName}’s page, or restart anyway and choose afterwards.`,
      orphaned: (one: boolean) =>
        `${one ? "It was" : "They were"} written for a bot that’s no longer connected, so ${one ? "it" : "they"} can’t be saved here. Copy ${one ? "it" : "them"} before you restart.`,
      copied: "Copied. Paste it somewhere safe.",
      copyFailed: (orphaned: boolean) =>
        orphaned ? "Botto couldn’t copy the text. Try copying it again." : `Botto couldn’t copy the text. Copy it from ${botName}’s page instead.`,
    };
  }
  return {
    keep: "Keep Botto open",
    leave: reason === "quit" ? "Quit without saving" : "Close without saving",
    next: "Keep Botto open to try again, or copy the text before you go.",
    conflict: (names: string) => `${names} changed somewhere else too. Keep Botto open to choose which version to keep.`,
    orphaned: (one: boolean) =>
      `${one ? "It was" : "They were"} written for a bot that’s no longer connected, so ${one ? "it" : "they"} can’t be saved here. Copy ${one ? "it" : "them"} before you go.`,
    copied: "Copied. Paste it somewhere safe before you go.",
    copyFailed: (orphaned: boolean) =>
      orphaned
        ? "Botto couldn’t copy the text. Try copying it again before you go."
        : "Botto couldn’t copy the text. Keep Botto open and copy it from the page.",
  };
}

function LeaveQuestion(props: {
  readonly reason: Leaving;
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
  const words = wordsFor(reason, botName);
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
            {words.keep}
          </Button>
          <Button variant="soft" onClick={() => onDone(true)}>
            {words.leave}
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
          ? words.orphaned(names.length === 1)
          : conflicted.length > 0
          ? words.conflict(joinNames(conflicted.map(({ part }) => proseTitle(part, botName))))
          : words.next}
      </p>
      <p>
        <LinkButton onClick={() => void copy()}>Copy the unsaved text</LinkButton>
      </p>
      {copied && (
        <p role="status">
          {copied === "copied" ? words.copied : words.copyFailed(orphaned)}
        </p>
      )}
    </Dialog>
  );
}

function joinNames(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
