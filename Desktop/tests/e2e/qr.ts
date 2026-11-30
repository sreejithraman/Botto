// Reads the QR code a window shows, as a phone's camera would: the SVG drawn
// to pixels, then decoded with jsQR.
import type { Locator } from "@playwright/test";
import jsQR from "jsqr";

export async function readQRCode(image: Locator): Promise<string | undefined> {
  const pixels = await image.evaluate(async (svg) => {
    const size = 400;
    const source = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(source);
    try {
      const picture = new Image(size, size);
      picture.src = url;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0, size, size);
      return { size, data: Array.from(context.getImageData(0, 0, size, size).data) };
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  return jsQR(Uint8ClampedArray.from(pixels.data), pixels.size, pixels.size)?.data;
}
