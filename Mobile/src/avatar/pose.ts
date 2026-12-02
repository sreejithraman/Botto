import { DONE_TURN_S, stateDefinition, type AvatarMood, type AvatarStateDefinition } from "open-bot-avatar";
import type { AvatarPresentation } from "./presentation";

// These are the three Botto poses used by the bundled material renderer as well.
const asking: AvatarStateDefinition = {
  id: "botto-asking",
  pose: () => ({ marks: [{
    weight: 1,
    mark: {
      id: "botto-question",
      parts: ({ unit, time }) => {
        const arc = (r: number, large: number, sweep: number, x: number, y: number) =>
          `A${r * unit} ${r * unit} 0 ${large} ${sweep} ${x * unit} ${y * unit}`;
        const hook = [
          `M${-0.26 * unit} ${-0.062 * unit}`,
          arc(0.26, 1, 1, 0.13, 0.163), arc(0.08, 0, 0, 0.09, 0.232),
          arc(0.09, 0, 1, -0.09, 0.232), arc(0.26, 0, 1, 0.04, 0.007),
          arc(0.08, 1, 0, -0.08, -0.062), arc(0.09, 0, 1, -0.26, -0.062), "Z",
        ].join("");
        const w = 0.52 * unit;
        const h = 0.645 * unit;
        const r = 0.115 * unit;
        const dot = `M${r} 0A${r} ${r} 0 1 1 ${-r} 0A${r} ${r} 0 1 1 ${r} 0Z`;
        const top = -(h + 0.1 * unit + 2 * r) / 2;
        const turn = 0.12 * Math.sin(2.4 * time);
        return [
          { shape: "botto-question-hook", d: hook, box: { x: -w / 2, y: -h / 2, w, h }, x: 0, y: top + h / 2, turn, scale: 1 },
          { shape: "botto-question-dot", d: dot, box: { x: -r, y: -r, w: 2 * r, h: 2 * r }, x: 0, y: -top - r, turn, scale: 1, round: true },
        ];
      },
    },
  }] }),
};

const sleeping: AvatarStateDefinition = {
  id: "botto-sleeping",
  pose: (ctx) => ({
    ...ctx.rest(2.2), blink: 1, gazeY: 0.5, gazeX: 0, roll: 4 + 2 * ctx.wave(7),
    sy: 1 + 0.02 * ctx.wave(4.5), sx: 1 - 0.012 * ctx.wave(4.5),
  }),
};

const replying: AvatarStateDefinition = {
  id: "botto-replying",
  pose: (ctx) => ({ ...stateDefinition("working").pose(ctx), ribbons: 0 }),
};

export const customStates = { asking, sleeping, replying };

export interface AvatarPose {
  readonly state: "idle" | "thinking" | "working" | "replying" | "asking" | "done" | "blocked" | "sleeping";
  readonly mood: AvatarMood;
}

export function avatarPose(presentation: AvatarPresentation, restingMood: AvatarMood, now: number, still: boolean): AvatarPose {
  switch (presentation.activity) {
    case "idle": return { state: "idle", mood: restingMood };
    case "thinking": return { state: "thinking", mood: restingMood };
    case "working":
    case "tools": return { state: "working", mood: restingMood };
    case "replying": return { state: "replying", mood: "happy" };
    case "needsYou": return { state: "asking", mood: restingMood };
    case "failed": return { state: "blocked", mood: restingMood };
    case "unavailable":
    case "offline": return { state: "sleeping", mood: restingMood };
    case "succeeded":
      return !still && (now - presentation.enteredAt) / 1_000 < DONE_TURN_S
        ? { state: "done", mood: "happy" }
        : { state: "idle", mood: restingMood };
  }
}

export function engineState(state: AvatarPose["state"]) {
  switch (state) {
    case "asking":
    case "sleeping":
    case "replying": return customStates[state];
    default: return state;
  }
}
