import {
  BlendMode, FillType, PaintStyle, Skia, StrokeCap, StrokeJoin, TileMode,
  type SkImage, type SkPath,
} from "@shopify/react-native-skia";
import type { Matrix } from "open-bot-avatar";
import type { AvatarGeometry } from "./geometry";
import type { avatarFinish } from "./look";

function skMatrix([a, b, c, d, x, y]: Matrix) {
  return Skia.Matrix([a, c, x, b, d, y, 0, 0, 1]);
}

function parseSvgPath(d: string, evenOdd = false): SkPath {
  const path = Skia.Path.MakeFromSVGString(d);
  if (!path) throw new Error("Open Bot Avatar produced an invalid path");
  return evenOdd ? Skia.PathBuilder.Make().addPath(path).setFillType(FillType.EvenOdd).detach() : path;
}

const sectionPaths = new Map<string, SkPath>();
function sectionPath(d: string, evenOdd: boolean): SkPath {
  const key = `${evenOdd ? "e" : "w"}${d}`;
  const cached = sectionPaths.get(key);
  if (cached) return cached;
  const result = parseSvgPath(d, evenOdd);
  if (sectionPaths.size >= 768) sectionPaths.delete(sectionPaths.keys().next().value!);
  sectionPaths.set(key, result);
  return result;
}

function paint(color: string) {
  const result = Skia.Paint();
  result.setAntiAlias(true);
  result.setColor(Skia.Color(color));
  return result;
}

function stroke(color: string, width: number) {
  const result = paint(color);
  result.setStyle(PaintStyle.Stroke);
  result.setStrokeWidth(width);
  result.setStrokeCap(StrokeCap.Round);
  result.setStrokeJoin(StrokeJoin.Round);
  return result;
}

export function avatarPicture(
  frame: AvatarGeometry, finish: ReturnType<typeof avatarFinish>, size: number, pixelRatio: number, originalColor: string, pad = 0,
) {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, size + 2 * pad, size + 2 * pad));
  canvas.translate(pad, pad);
  const host = finish.host;
  const shadow = host?.shadow;
  const glow = host?.glow;
  if (shadow || glow) {
    const layer = Skia.Paint();
    const unit = size * (host.outlineUnit ?? host.glowUnit ?? 0.025);
    const dropShadow = (y: number, radius: number, color: string, input?: ReturnType<typeof Skia.ImageFilter.MakeDropShadow>) =>
      Skia.ImageFilter.MakeDropShadow(0, y * unit, radius * unit / 2, radius * unit / 2, Skia.Color(color), input);
    const filter = shadow ? dropShadow(shadow.y, shadow.blur, shadow.color)
      : glow?.reduce<ReturnType<typeof dropShadow> | undefined>(
        (input, { radius }) => dropShadow(0, radius, originalColor, input), undefined);
    if (filter) layer.setImageFilter(filter);
    canvas.saveLayer(layer);
  }

  canvas.scale(size / 100, size / 100);
  canvas.concat(skMatrix(frame.root));
  const body = paint(finish.body);
  const ink = paint(finish.ink);
  const outline = host?.outline && stroke(host.outline, 200 * (host.outlineUnit ?? 0.025));
  const edge = finish.edge && stroke(finish.edge, 200 / (size * pixelRatio));
  for (const undercoat of [outline, edge]) {
    if (!undercoat) continue;
    for (const layer of frame.layers) {
      if (layer.kind !== "slice") continue;
      canvas.save();
      canvas.concat(skMatrix(layer.matrix));
      canvas.drawPath(sectionPath(layer.d, layer.evenOdd), undercoat);
      canvas.restore();
    }
  }

  for (const layer of frame.layers) {
    canvas.save();
    canvas.concat(skMatrix(layer.matrix));
    switch (layer.kind) {
      case "slice":
        canvas.drawPath(sectionPath(layer.d, layer.evenOdd), body);
        break;
      case "pill": {
        const rect = Skia.XYWHRect(layer.x, layer.y, layer.width, layer.height);
        canvas.drawRRect(Skia.RRectXY(rect, layer.radius, layer.radius), ink);
        break;
      }
      case "eye":
        canvas.drawPath(parseSvgPath(layer.d), ink);
        break;
      case "arc":
        canvas.drawPath(parseSvgPath(layer.d), stroke(finish.ink, layer.strokeWidth));
        break;
      case "ribbon": {
        const { x1, y1, x2, y2, stops } = layer.gradient;
        const ribbon = paint(stops[0]);
        ribbon.setShader(Skia.Shader.MakeLinearGradient(
          Skia.Point(x1, y1), Skia.Point(x2, y2), stops.map((stop) => Skia.Color(stop)), null, TileMode.Clamp,
        ));
        canvas.drawPath(parseSvgPath(layer.d), ribbon);
        break;
      }
    }
    canvas.restore();
  }
  if (shadow || glow) canvas.restore();
  return recorder.finishRecordingAsPicture();
}

export function materialPicture(image: SkImage, size: number, edge: string | undefined, pixelRatio: number, pad: number) {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, size + 2 * pad, size + 2 * pad));
  canvas.translate(pad, pad);
  const src = Skia.XYWHRect(0, 0, image.width(), image.height());
  const plain = paint("#ffffff");
  if (edge) {
    const rim = paint("#ffffff");
    rim.setColorFilter(Skia.ColorFilter.MakeBlend(Skia.Color(edge), BlendMode.SrcIn));
    const pixel = 1 / pixelRatio;
    for (const [x, y] of [[pixel, 0], [-pixel, 0], [0, pixel], [0, -pixel]]) {
      canvas.drawImageRect(image, src, Skia.XYWHRect(x, y, size, size), rim);
    }
  }
  canvas.drawImageRect(image, src, Skia.XYWHRect(0, 0, size, size), plain);
  return recorder.finishRecordingAsPicture();
}

/** Find the projected contour where the overlay meets the face. */
export function cueAnchor(frame: AvatarGeometry, top: boolean) {
  const slices = frame.layers.flatMap((layer) => layer.kind === "slice"
    ? [Skia.PathBuilder.Make().addPath(sectionPath(layer.d, layer.evenOdd))
      .setFillType(layer.evenOdd ? FillType.EvenOdd : FillType.Winding)
      .transform(skMatrix(layer.matrix)).transform(skMatrix(frame.root)).detach()]
    : []);
  if (slices.length === 0) return { x: 50, y: 50 };
  const bounds = slices.map((path) => path.getBounds());
  const x = (Math.min(...bounds.map((r) => r.x)) + Math.max(...bounds.map((r) => r.x + r.width))) / 2;
  const y = (Math.min(...bounds.map((r) => r.y)) + Math.max(...bounds.map((r) => r.y + r.height))) / 2;
  const direction = top ? -1 : 1;
  for (let distance = 55; distance >= 0; distance -= 0.5) {
    if (slices.some((path) => path.contains(x + distance, y + direction * distance))) {
      const clearance = top ? 10 : 0;
      return { x: x + distance + clearance, y: y + direction * (distance + clearance) };
    }
  }
  return { x, y };
}
