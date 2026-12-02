import type { BotLook, Space } from "@botto/core/contract";
import { displayTitle, resolveLook, sanitizeSpaceIconSVG } from "@botto/core/domain";
import { BlendMode, matchFont, PaintStyle, Skia, type SkCanvas } from "@shopify/react-native-skia";
import { renderAvatarSvg, validateAvatar } from "open-bot-avatar";
import { useMemo } from "react";
import { type ImageURISource, useWindowDimensions } from "react-native";

function rasterize(size: number, scale: number, draw: (canvas: SkCanvas) => void): ImageURISource | undefined {
  const pixels = Math.round(size * scale);
  const surface = Skia.Surface.Make(pixels, pixels);
  if (!surface) return undefined;
  try {
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color("transparent"));
    canvas.scale(scale, scale);
    draw(canvas);
    const image = surface.makeImageSnapshot();
    try {
      return { uri: `data:image/png;base64,${image.encodeToBase64()}`, width: size, height: size, scale };
    } finally {
      image.dispose();
    }
  } finally {
    surface.dispose();
  }
}

function drawSvg(canvas: SkCanvas, svg: string, size: number) {
  const image = Skia.SVG.MakeFromString(svg);
  if (!image) return;
  try {
    canvas.drawSvg(image, size, size);
  } finally {
    image.dispose();
  }
}

export function useStillFace(look?: BotLook) {
  const { scale } = useWindowDimensions();
  return useMemo(() => {
    const { definition, color, mood } = resolveLook(look, {
      validate(value) {
        const result = validateAvatar(value);
        return result.ok ? result.value : undefined;
      },
    });
    // Skia's SVG parser resolves reused body paths through xlink:href.
    const svg = renderAvatarSvg(definition, { color, mood, size: 28, reducedMotion: true })
      .replace("<svg ", '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
      .replaceAll("<use href=", "<use xlink:href=");
    return rasterize(28, scale, (canvas) => drawSvg(canvas, svg, 28));
  }, [look, scale]);
}

export function spaceLetter(item: Space) {
  return Array.from(displayTitle(item))[0]?.toLocaleUpperCase() ?? "";
}

const pinImages = new Map<string, { default: ImageURISource; selected: ImageURISource }>();

export function pinImagesFor(item: Space, scale: number) {
  const svg = sanitizeSpaceIconSVG(item.icon?.svg)?.replace('stroke="currentColor"', 'stroke="#000000"');
  const letter = spaceLetter(item);
  const key = JSON.stringify([scale, svg ?? letter]);
  const cached = pinImages.get(key);
  if (cached) return cached;

  function image(selected: boolean) {
    return rasterize(25, scale, (canvas) => {
      if (svg) {
        drawSvg(canvas, svg, 25);
        return;
      }
      const paint = Skia.Paint();
      const font = matchFont({ fontFamily: "System", fontSize: 13, fontWeight: "700" });
      try {
        paint.setAntiAlias(true);
        paint.setStrokeWidth(2);
        paint.setStyle(selected ? PaintStyle.Fill : PaintStyle.Stroke);
        canvas.drawCircle(12.5, 12.5, 11, paint);
        // Punch the letter out of the filled template so UIKit can tint the whole image.
        paint.setStyle(PaintStyle.Fill);
        if (selected) paint.setBlendMode(BlendMode.Clear);
        const bounds = font.measureText(letter);
        canvas.drawText(letter, 12.5 - bounds.x - bounds.width / 2, 12.5 - bounds.y - bounds.height / 2, paint, font);
      } finally {
        font.dispose();
        paint.dispose();
      }
    });
  }

  const normal = image(false);
  const selected = svg ? normal : image(true);
  if (!normal || !selected) return undefined;
  const images = { default: normal, selected };
  if (pinImages.size >= 64) pinImages.clear();
  pinImages.set(key, images);
  return images;
}
