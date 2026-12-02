import type { HapticMode, HapticPlayback, HapticPreferences } from "../../modules/botto-haptics";

export type HapticEvent =
  | "selection"
  | "avatarSelection"
  | "accepted"
  | "surface"
  | "attention"
  | "replyFinished"
  | "celebration"
  | "stopped"
  | "warning"
  | "error"
  | "streaming";

export interface Haptics {
  play(event: HapticEvent): void;
  cancel(): void;
}

interface HapticPolicyOptions {
  output: { play(playback: HapticPlayback): void; cancel(): void };
  readPreferences(): HapticPreferences;
  writePreferences(preferences: HapticPreferences): void;
  now(): number;
  isActive(): boolean;
}

export function createHaptics(options: HapticPolicyOptions) {
  const stored = options.readPreferences();
  let preferences: HapticPreferences = {
    mode: stored.mode === "off" || stored.mode === "subtle" ? stored.mode : "playful",
    streamingEnabled: stored.streamingEnabled,
  };
  let lastStreaming = -Infinity;
  let protectedUntil = -Infinity;
  let decorativeUntil = -Infinity;
  const listeners = new Set<() => void>();

  function cancel() {
    options.output.cancel();
    lastStreaming = protectedUntil = decorativeUntil = -Infinity;
  }

  function update(next: HapticPreferences) {
    if (preferences.mode === next.mode && preferences.streamingEnabled === next.streamingEnabled) return;
    options.writePreferences(next);
    preferences = next;
    cancel();
    for (const listener of listeners) listener();
  }

  function play(event: HapticEvent) {
    if (preferences.mode === "off" || !options.isActive()) {
      cancel();
      return;
    }
    const now = options.now();
    const important = event === "warning" || event === "error";
    if (!important && now < protectedUntil) return;

    if (event === "streaming") {
      if (!preferences.streamingEnabled || now < decorativeUntil || now - lastStreaming < 320) return;
      lastStreaming = now;
    } else {
      if ((event === "attention" || event === "replyFinished") && now < decorativeUntil) return;
      options.output.cancel();
      decorativeUntil = -Infinity;
    }
    if (important) protectedUntil = now + 250;
    const playback = commandFor(event, preferences.mode === "playful");
    if (playback.kind === "knock" || playback.kind === "celebration") decorativeUntil = now + 180;
    options.output.play(playback);
  }

  return {
    play,
    cancel,
    getPreferences: () => preferences,
    setMode: (mode: HapticMode) => update({ ...preferences, mode }),
    setStreamingEnabled: (streamingEnabled: boolean) => {
      if (preferences.mode !== "off") update({ ...preferences, streamingEnabled });
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

function commandFor(event: HapticEvent, playful: boolean): HapticPlayback {
  switch (event) {
    case "selection": return { kind: "selection" };
    case "avatarSelection": return playful
      ? { kind: "impact", style: "soft", intensity: 0.45 }
      : { kind: "selection" };
    case "accepted": return { kind: "impact", style: "light", intensity: 0.65 };
    case "surface": return { kind: "impact", style: "soft", intensity: playful ? 0.55 : 0.35 };
    case "attention": return playful
      ? { kind: "knock" }
      : { kind: "impact", style: "soft", intensity: 0.5 };
    case "replyFinished": return { kind: "impact", style: "soft", intensity: 0.45 };
    case "celebration": return playful ? { kind: "celebration" } : { kind: "notification", style: "success" };
    case "stopped": return { kind: "impact", style: "medium", intensity: 0.65 };
    case "warning": return { kind: "notification", style: "warning" };
    case "error": return { kind: "notification", style: "error" };
    case "streaming": return { kind: "impact", style: "soft", intensity: 0.2 };
  }
}
