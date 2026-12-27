import type { Rect } from "./ocrMapping";

export interface PixelVerificationResult {
  allBoxesSolidBlack: boolean;
  checkedBoxes: number;
  checkedPixels: number;
  nonBlackPixels: number;
}

/**
 * Verifies that every pixel inside every selected redaction box
 * in the exported PNG's RGBA buffer is solid black (0, 0, 0, 255).
 */
export function verifyExportedPixels(
  rgba: Uint8ClampedArray,
  imageWidth: number,
  imageHeight: number,
  boxes: Rect[]
): PixelVerificationResult {
  let checkedPixels = 0;
  let nonBlackPixels = 0;

  for (const box of boxes) {
    const startX = Math.max(0, Math.floor(box.x));
    const startY = Math.max(0, Math.floor(box.y));
    const endX = Math.min(imageWidth, Math.ceil(box.x + box.width));
    const endY = Math.min(imageHeight, Math.ceil(box.y + box.height));

    for (let y = startY; y < endY; y++) {
      for (let x = startX; x < endX; x++) {
        const idx = (y * imageWidth + x) * 4;
        checkedPixels++;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const a = rgba[idx + 3];
        if (r !== 0 || g !== 0 || b !== 0 || a !== 255) {
          nonBlackPixels++;
        }
      }
    }
  }

  return {
    allBoxesSolidBlack: nonBlackPixels === 0,
    checkedBoxes: boxes.length,
    checkedPixels,
    nonBlackPixels,
  };
}

/**
 * Renders the source image onto a fresh canvas, paints solid black pixels
 * over all active redaction boxes, and exports a flattened PNG Blob
 * (no layers, no EXIF/metadata).
 */
export async function exportFlattenedPng(
  image: HTMLImageElement,
  boxes: Rect[]
): Promise<{ blob: Blob; imageData: ImageData; width: number; height: number }> {
  const width = image.naturalWidth;
  const height = image.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create 2D canvas context");
  }

  ctx.drawImage(image, 0, 0, width, height);
  ctx.fillStyle = "#000000";

  for (const box of boxes) {
    const x = Math.max(0, Math.floor(box.x));
    const y = Math.max(0, Math.floor(box.y));
    const w = Math.min(width - x, Math.ceil(box.width + (box.x - x)));
    const h = Math.min(height - y, Math.ceil(box.height + (box.y - y)));
    if (w > 0 && h > 0) {
      ctx.fillRect(x, y, w, h);
    }
  }

  const imageData = ctx.getImageData(0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("PNG export failed"));
    }, "image/png");
  });

  return { blob, imageData, width, height };
}
