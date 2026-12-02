import { fakeSeeds } from "@botto/core/fake";
import { pinImagesFor } from "./shellIcons";

const mockDrawText = jest.fn();
const mockDrawCircle = jest.fn();

jest.mock("@shopify/react-native-skia", () => ({
  BlendMode: { Clear: "clear" },
  PaintStyle: { Fill: "fill", Stroke: "stroke" },
  matchFont: () => ({
    getGlyphIDs: () => [11],
    measureText: () => ({ x: 0, y: 0, width: 8, height: 10 }),
    dispose: () => {},
  }),
  Skia: {
    Color: () => 0,
    Paint: () => ({
      setAntiAlias: () => {}, setStrokeWidth: () => {}, setStyle: () => {}, setBlendMode: () => {}, dispose: () => {},
    }),
    Surface: {
      Make: () => ({
        getCanvas: () => ({ clear: () => {}, scale: () => {}, drawText: mockDrawText, drawCircle: mockDrawCircle }),
        makeImageSnapshot: () => ({ encodeToBase64: () => "fixture", dispose: () => {} }),
        dispose: () => {},
      }),
    },
  },
}));

const item = fakeSeeds.default.spaces.find(({ id }) => id === "thread-garden")!;

beforeEach(() => {
  mockDrawText.mockClear();
  mockDrawCircle.mockClear();
});

test.each(["🇵🇹 Lisbon", "👩🏽‍💻 Work", "1️⃣ First"])("uses a bounded mark for an emoji tab initial in %s", (title) => {
  expect(pinImagesFor({ ...item, title }, 3)).toBeDefined();
  expect(mockDrawText).not.toHaveBeenCalled();
  expect(mockDrawCircle.mock.calls.map(([, , radius]) => radius)).toEqual([10, 2, 11, 2]);
});

test("uses the initial for a normal letter tab mark", () => {
  expect(pinImagesFor(item, 3)).toBeDefined();
  expect(mockDrawText.mock.calls.map(([letter]) => letter)).toEqual(["G", "G"]);
});
