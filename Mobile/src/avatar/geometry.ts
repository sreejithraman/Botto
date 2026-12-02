import {
  avatarFrame, type AvatarDefinition, type EyeMark, type FrameShape, type Matrix, type RenderOptions,
} from "open-bot-avatar";

type Layer = { matrix: Matrix } & (
  | { kind: "slice"; d: string; evenOdd: boolean }
  | ({ kind: "pill" } & Omit<Extract<EyeMark, { shape: "pill" }>, "shape">)
  | ({ kind: "arc" } & Omit<Extract<EyeMark, { shape: "arc" }>, "shape">)
  | { kind: "eye"; d: string }
  | { kind: "ribbon"; d: string; gradient: Extract<FrameShape, { kind: "ribbon" }>["gradient"] }
);

export interface AvatarGeometry {
  readonly root: Matrix;
  readonly layers: readonly Layer[];
  readonly color: string;
  readonly ink: string;
}

/** Resolve the engine's path table into the ordered, viewBox-space layers Skia paints. */
export function avatarGeometry(definition: AvatarDefinition, options: RenderOptions): AvatarGeometry {
  const frame = avatarFrame(definition, options);
  const paths = new Map(frame.paths.map((path) => [path.id, path]));
  const layers = frame.shapes.map(({ matrix, ...shape }): Layer => {
    switch (shape.kind) {
      case "slice": {
        const { d, evenOdd } = paths.get(shape.path)!;
        return { kind: "slice", d, evenOdd, matrix };
      }
      case "ribbon":
        return { kind: "ribbon", d: shape.d, gradient: shape.gradient, matrix };
      case "eye": {
        const eye = shape.mark;
        if (eye.shape === "pill") {
          return { kind: "pill", matrix, x: eye.x, y: eye.y, width: eye.width, height: eye.height, radius: eye.radius };
        }
        if (eye.shape === "arc") return { kind: "arc", matrix, d: eye.d, strokeWidth: eye.strokeWidth };
        return { kind: "eye", matrix, d: eye.d };
      }
    }
  });
  return { root: frame.root, layers, color: frame.color, ink: frame.ink };
}
