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

export const haptics: Haptics = {
  play() {},
  cancel() {},
};
