import type { HapticEvent, Haptics } from "./policy";

type ActionOutcome = "accepted" | "uncertain" | "failed" | "cancelled";

const actionEvents = {
  accepted: "accepted",
  uncertain: "warning",
  failed: "error",
  cancelled: undefined,
} satisfies Record<ActionOutcome, HapticEvent | undefined>;

type ConversationSignal =
  | { id: string; kind: "turnStarted" | "replyText" | "request" }
  | { id: string; kind: "stopped"; turnId: string };

interface ConversationHapticUpdate {
  lineage: string;
  reaction?: { id: string; kind: "succeeded" | "failed" };
  signal?: ConversationSignal;
}

interface PendingStop {
  turnId: string;
  acknowledged: boolean;
  stopped: boolean;
}

/** The conversation owner supplies the current opening, receipts, and live signals. */
export function createConversationHaptics(haptics: Haptics) {
  let reader: string | null = null;
  let visible = false;
  let readerLifetime = 0;
  let lineage: string | undefined;
  let stop: PendingStop | undefined;
  const reactions = new Set<string>();
  const signals = new Set<string>();

  function hide() {
    if (visible) haptics.cancel();
    visible = false;
  }

  function emit(event: HapticEvent | undefined) {
    if (visible && event) haptics.play(event);
  }

  function beginOperation(selection: string, settle: (outcome: ActionOutcome) => void) {
    const lifetime = readerLifetime;
    let pending = selection === reader;
    return (outcome: ActionOutcome) => {
      if (!pending || lifetime !== readerLifetime) return;
      pending = false;
      settle(outcome);
    };
  }

  function finishStop() {
    if (!stop?.acknowledged || !stop.stopped) return;
    stop = undefined;
    emit("stopped");
  }

  return {
    /** Use the opening's selection. Refreshed access for the same reader keeps its selection. */
    setReader(selection: string | null) {
      if (selection === reader) return;
      hide();
      reader = selection;
      readerLifetime++;
      lineage = undefined;
      stop = undefined;
      reactions.clear();
      signals.clear();
    },

    /** The transcript owner reports sheet coverage, blur, and app inactivity here. */
    setVisible(selection: string, shown: boolean) {
      if (selection !== reader || shown === visible) return;
      if (shown) visible = true;
      else hide();
    },

    beginAction(selection: string) {
      return beginOperation(selection, (outcome) => emit(actionEvents[outcome]));
    },

    beginStop(selection: string, turnId: string) {
      const operation: PendingStop = { turnId, acknowledged: false, stopped: false };
      if (selection === reader) stop = operation;
      return beginOperation(selection, (outcome) => {
        if (outcome === "accepted") {
          if (stop !== operation) return;
          operation.acknowledged = true;
          finishStop();
        } else {
          if (stop === operation) stop = undefined;
          emit(actionEvents[outcome]);
        }
      });
    },

    /** A lineage's first update seeds deduplication. A live request signal means a new actionable card. */
    observe(selection: string, update: ConversationHapticUpdate) {
      if (selection !== reader) return;
      const restored = update.lineage !== lineage;
      if (restored) {
        lineage = update.lineage;
        reactions.clear();
        signals.clear();
        stop = undefined;
      }

      const { reaction, signal } = update;
      const newReaction = reaction && !reactions.has(reaction.id);
      const newSignal = signal && !signals.has(signal.id);
      if (reaction) reactions.add(reaction.id);
      if (signal) signals.add(signal.id);
      if (restored) return;

      if (newReaction) {
        if (!stop?.stopped) stop = undefined;
        emit(reaction.kind === "succeeded" ? "replyFinished" : "error");
      }
      if (!newSignal) return;
      switch (signal.kind) {
        case "turnStarted":
          // A queued turn can start after the stopped signal and before the receipt.
          if (!stop?.stopped) stop = undefined;
          break;
        case "replyText":
          emit("streaming");
          break;
        case "request":
          emit("attention");
          break;
        case "stopped":
          if (stop?.turnId !== signal.turnId) break;
          if (!visible) {
            stop = undefined;
            break;
          }
          stop.stopped = true;
          finishStop();
          break;
      }
    },
  };
}
