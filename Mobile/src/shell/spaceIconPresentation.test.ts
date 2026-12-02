import { sanitizeSpaceIconSVG, spaceGlyphs } from "@botto/core/domain";
import { selectedSpaceIconSVG } from "./spaceIconPresentation";

test("fills the selected drawing's body without filling outlined details or catalog glyphs", () => {
  const detail = '<circle cx="12" cy="12" r="2" fill="none"/>';
  const drawing = sanitizeSpaceIconSVG(`<svg><rect x="2" y="2" width="20" height="20"/>${detail}</svg>`)!;
  const selected = selectedSpaceIconSVG(drawing);
  expect(selected).toMatch(/^<svg [^>]* fill="currentColor"/u);
  expect(selected).toContain(detail);

  const house = spaceGlyphs.find(({ id }) => id === "house")!;
  expect(selectedSpaceIconSVG(house.svg)).toBe(house.svg);
});
