import type { BotLook, Space } from "@botto/core/contract";
import { resolveLook } from "@botto/core/domain";
import { BlendMode, matchFont, PaintStyle, Skia, type SkCanvas } from "@shopify/react-native-skia";
import { renderAvatarSvg, validateAvatar } from "open-bot-avatar";
import { useMemo } from "react";
import { type ImageURISource, useWindowDimensions } from "react-native";
import { selectedSpaceIconSVG, spaceIconPresentation } from "./spaceIconPresentation";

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
  if (!image) return false;
  try {
    canvas.drawSvg(image, size, size);
  } finally {
    image.dispose();
  }
  return true;
}

export function useStillFace(look?: BotLook, size = 28) {
  const { scale } = useWindowDimensions();
  return useMemo(() => {
    const { definition, color, mood } = resolveLook(look, {
      validate(value) {
        const result = validateAvatar(value);
        return result.ok ? result.value : undefined;
      },
    });
    // Skia's SVG parser resolves reused body paths through xlink:href.
    const svg = renderAvatarSvg(definition, { color, mood, size, reducedMotion: true })
      .replace("<svg ", '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
      .replaceAll("<use href=", "<use xlink:href=");
    return rasterize(size, scale, (canvas) => drawSvg(canvas, svg, size));
  }, [look, scale, size]);
}

const pinImages = new Map<string, { default: ImageURISource; selected: ImageURISource }>();
const tabIconSize = 24;
const emojiInitial = /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/u;

export function pinImagesFor(item: Space, scale: number) {
  const { icon, letter } = spaceIconPresentation(item);
  const key = JSON.stringify([scale, icon?.svg, letter]);
  const cached = pinImages.get(key);
  if (cached) return cached;

  function image(selected: boolean) {
    return rasterize(tabIconSize, scale, (canvas) => {
      if (icon) {
        const svg = selected ? selectedSpaceIconSVG(icon.svg) : icon.svg;
        if (drawSvg(canvas, svg.replaceAll('="currentColor"', '="#000000"'), tabIconSize)) return;
      }
      const paint = Skia.Paint();
      const center = tabIconSize / 2;
      try {
        paint.setAntiAlias(true);
        paint.setStrokeWidth(2);
        paint.setStyle(selected ? PaintStyle.Fill : PaintStyle.Stroke);
        canvas.drawCircle(center, center, selected ? 11 : 10, paint);
        // Punch the letter out of the filled template so UIKit can tint the whole image.
        paint.setStyle(PaintStyle.Fill);
        if (selected) paint.setBlendMode(BlendMode.Clear);
        // This font draws one monochrome run. Use a centered dot for emoji sequences.
        if (!emojiInitial.test(letter)) {
          const font = matchFont({ fontFamily: "System", fontSize: 13, fontWeight: "700" });
          try {
            const bounds = font.measureText(letter);
            const fits = bounds.width > 0 && bounds.width <= 16 && bounds.height > 0 && bounds.height <= 16;
            if (fits && font.getGlyphIDs(letter).every((glyph) => glyph !== 0)) {
              canvas.drawText(letter, center - bounds.x - bounds.width / 2, center - bounds.y - bounds.height / 2, paint, font);
              return;
            }
          } finally {
            font.dispose();
          }
        }
        canvas.drawCircle(center, center, 2, paint);
      } finally {
        paint.dispose();
      }
    });
  }

  const normal = image(false);
  const selected = image(true);
  if (!normal || !selected) return undefined;
  const images = { default: normal, selected };
  if (pinImages.size >= 64) pinImages.clear();
  pinImages.set(key, images);
  return images;
}
