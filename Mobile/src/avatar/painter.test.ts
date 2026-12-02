import { Skia } from "@shopify/react-native-skia";
import type { AvatarGeometry } from "./geometry";
import { avatarPicture } from "./painter";

jest.mock("@shopify/react-native-skia", () => {
  const noop = () => {};
  const canvas = { translate: noop, scale: noop, concat: noop, save: noop, restore: noop, drawPath: noop };
  const skia = {
    Color(value: string) {
      if (this !== skia) throw new Error("Skia.Color requires its native receiver");
      return value;
    },
    Paint: () => ({ setAntiAlias: noop, setColor: noop, setShader: noop }),
    PictureRecorder: () => ({ beginRecording: () => canvas, finishRecordingAsPicture: () => ({}) }),
    Path: { MakeFromSVGString: () => ({}) },
    Shader: { MakeLinearGradient: jest.fn() },
    Point: (x: number, y: number) => ({ x, y }),
    XYWHRect: noop,
    Matrix: noop,
  };
  return { Skia: skia, TileMode: { Clamp: 0 } };
});

test("passes ribbon gradient stops through the bound native color API", () => {
  const frame: AvatarGeometry = {
    root: [1, 0, 0, 1, 0, 0], color: "#7766ff", ink: "#111111",
    layers: [{
      kind: "ribbon", matrix: [1, 0, 0, 1, 0, 0], d: "M0 0L10 0L0 10Z",
      gradient: { x1: 0, y1: 0, x2: 10, y2: 10, stops: ["#dd8855", "#994411"] },
    }],
  };
  avatarPicture(frame, {
    body: frame.color, ink: frame.ink, depth: 6, edge: undefined, host: undefined,
  }, 80, 3, frame.color);
  expect(Skia.Shader.MakeLinearGradient).toHaveBeenCalledWith(
    { x: 0, y: 0 }, { x: 10, y: 10 }, ["#dd8855", "#994411"], null, 0,
  );
});
