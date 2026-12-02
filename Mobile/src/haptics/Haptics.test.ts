import { createHaptics } from "./policy";
import type { HapticPlayback, HapticPreferences } from "../../modules/botto-haptics";

function fixture() {
  const play = jest.fn<void, [HapticPlayback]>();
  const cancel = jest.fn();
  let time = 10;
  let active = true;
  let saved: HapticPreferences = { mode: "playful", streamingEnabled: false };
  const create = () => createHaptics({
    output: { play, cancel },
    readPreferences: () => saved,
    writePreferences: (value) => { saved = value; },
    now: () => time,
    isActive: () => active,
  });
  return {
    haptics: create(), create, play, cancel,
    advance(ms: number) { time += ms; },
    setActive(value: boolean) { active = value; },
  };
}

test("Off and inactive playback are discarded without replay", () => {
  const { haptics, play, setActive } = fixture();
  haptics.setMode("off");
  haptics.play("celebration");
  haptics.setMode("playful");
  setActive(false);
  haptics.play("attention");
  setActive(true);
  expect(play).not.toHaveBeenCalled();

  haptics.play("accepted");
  expect(play).toHaveBeenCalledWith({ kind: "impact", style: "light", intensity: 0.65 });
});

test("preferences persist through a fresh policy and changing them cancels playback", () => {
  const { haptics, create, play, cancel } = fixture();
  expect(haptics.getPreferences()).toEqual({ mode: "playful", streamingEnabled: false });
  haptics.setMode("subtle");
  haptics.setStreamingEnabled(true);
  expect(create().getPreferences()).toEqual({ mode: "subtle", streamingEnabled: true });
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(play).not.toHaveBeenCalled();

  haptics.setMode("off");
  haptics.setStreamingEnabled(false);
  expect(create().getPreferences()).toEqual({ mode: "off", streamingEnabled: true });
});

test("Done stays small while Knock and Ta-da follow the selected mode", () => {
  const { haptics, play, advance } = fixture();
  haptics.play("attention");
  advance(180);
  haptics.play("replyFinished");
  haptics.play("celebration");
  haptics.setMode("subtle");
  haptics.play("attention");
  haptics.play("replyFinished");
  haptics.play("celebration");
  expect(play.mock.calls.flat()).toEqual([
    { kind: "knock" },
    { kind: "impact", style: "soft", intensity: 0.45 },
    { kind: "celebration" },
    { kind: "impact", style: "soft", intensity: 0.5 },
    { kind: "impact", style: "soft", intensity: 0.45 },
    { kind: "notification", style: "success" },
  ]);
});

test("streaming is opt-in, at least 320 ms apart, and never queued", () => {
  const { haptics, play, advance } = fixture();
  haptics.play("streaming");
  haptics.setStreamingEnabled(true);
  expect(play).not.toHaveBeenCalled();
  haptics.play("streaming");
  advance(319);
  haptics.play("streaming");
  expect(play).toHaveBeenCalledTimes(1);
  advance(1);
  haptics.play("streaming");
  expect(play.mock.calls.flat()).toEqual([
    { kind: "impact", style: "soft", intensity: 0.2 },
    { kind: "impact", style: "soft", intensity: 0.2 },
  ]);
  haptics.setMode("off");
  advance(1_000);
  haptics.play("streaming");
  expect(play).toHaveBeenCalledTimes(2);
});

test("a flourish drops passive accents and direct input can interrupt it", () => {
  const { haptics, play, cancel } = fixture();
  haptics.setStreamingEnabled(true);
  haptics.play("celebration");
  cancel.mockClear();
  haptics.play("replyFinished");
  haptics.play("attention");
  haptics.play("streaming");
  expect(cancel).not.toHaveBeenCalled();
  haptics.play("selection");
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(play.mock.calls.flat()).toEqual([{ kind: "celebration" }, { kind: "selection" }]);
});

test("error interrupts a flourish and protects against coincident lower-priority feedback", () => {
  const { haptics, play, cancel, advance } = fixture();
  haptics.setStreamingEnabled(true);
  haptics.play("celebration");
  cancel.mockClear();
  haptics.play("error");
  haptics.play("accepted");
  haptics.play("replyFinished");
  haptics.play("streaming");
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(play.mock.calls.flat()).toEqual([
    { kind: "celebration" }, { kind: "notification", style: "error" },
  ]);
  advance(250);
  haptics.play("replyFinished");
  expect(play).toHaveBeenLastCalledWith({ kind: "impact", style: "soft", intensity: 0.45 });
});
