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
  let presentation = 0;
  let lineage: string | undefined;
  let stop: PendingStop | undefined;
  const reactions = new Set<string>();
  const signals = new Set<string>();

  function hide() {
    if (visible) haptics.cancel();
    visible = false;
    presentation++;
    stop = undefined;
  }

  function finishStop() {
    if (!stop?.acknowledged || !stop.stopped) return;
    stop = undefined;
    haptics.play("stopped");
  }

  return {
    /** Use the opening's selection. Refreshed access for the same reader keeps its selection. */
    setReader(selection: string | null) {
      if (selection === reader) return;
      hide();
      reader = selection;
      lineage = undefined;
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
      const lifetime = presentation;
      let pending = visible && selection === reader;
      return (outcome: ActionOutcome) => {
        if (!pending) return;
        pending = false;
        const event = actionEvents[outcome];
        if (event && lifetime === presentation) haptics.play(event);
      };
    },

    beginStop(selection: string, turnId: string) {
      const operation: PendingStop = { turnId, acknowledged: false, stopped: false };
      if (visible && selection === reader) stop = operation;
      return (outcome: ActionOutcome) => {
        if (stop !== operation || operation.acknowledged) return;
        if (outcome === "accepted") {
          operation.acknowledged = true;
          finishStop();
        } else {
          stop = undefined;
          const event = actionEvents[outcome];
          if (event) haptics.play(event);
        }
      };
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
      if (restored || !visible) return;

      if (newReaction) {
        stop = undefined;
        haptics.play(reaction.kind === "succeeded" ? "replyFinished" : "error");
      }
      if (!newSignal) return;
      switch (signal.kind) {
        case "turnStarted":
          stop = undefined;
          break;
        case "replyText":
          haptics.play("streaming");
          break;
        case "request":
          haptics.play("attention");
          break;
        case "stopped":
          if (stop?.turnId === signal.turnId) {
            stop.stopped = true;
            finishStop();
          }
          break;
      }
    },
  };
}
