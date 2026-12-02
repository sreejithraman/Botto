/** One cue per presentation, even when the first appearance is suppressed. */
export function createHapticPresentation(play: () => void) {
  let consumed = false;

  return {
    appear(enabled: boolean) {
      if (consumed) return;
      consumed = true;
      if (enabled) play();
    },
    retire() { consumed = true; },
  };
}
