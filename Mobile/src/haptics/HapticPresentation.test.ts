import { createHapticPresentation } from "./presentation";

test("a presentation plays once across redraw and again after reopening", () => {
  const play = jest.fn();
  const first = createHapticPresentation(play);
  first.appear(true);
  first.appear(true);
  expect(play).toHaveBeenCalledTimes(1);

  const second = createHapticPresentation(play);
  second.appear(true);
  expect(play).toHaveBeenCalledTimes(2);
});

test("a suppressed appearance is consumed without replay", () => {
  const play = jest.fn();
  const presentation = createHapticPresentation(play);
  presentation.appear(false);
  presentation.appear(true);
  expect(play).not.toHaveBeenCalled();
});

test("a cancelled presentation ignores a late arrival", () => {
  const play = jest.fn();
  const presentation = createHapticPresentation(play);
  presentation.retire();
  presentation.appear(true);
  expect(play).not.toHaveBeenCalled();
});
