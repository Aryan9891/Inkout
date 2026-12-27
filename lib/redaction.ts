import type { Rect } from "./ocrMapping";

export interface PixelVerificationResult {
  allBoxesSolidBlack: boolean;
  checkedBoxes: number;
  checkedPixels: number;
  nonBlackPixels: number;
}

/**
 * Computes average luminance (sampling every 16th pixel for speed)
 * to detect dark-mode screenshots where Tesseract OCR performs poorly.
 */
export function isDarkImage(rgba: Uint8ClampedArray): boolean {
  if (rgba.length < 4) return false;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < rgba.length; i += 64) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    sum += lum;
    count++;
  }
  return count > 0 && sum / count < 110;
}

/**
 * Returns an offscreen canvas for OCR. If the image is predominantly dark,
 * inverts colors so Tesseract sees dark text on light paper (1:1 coordinates).
 */
export function prepareCanvasForOcr(
  image: HTMLImageElement
): { canvas: HTMLCanvasElement; inverted: boolean } {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D canvas context");

  ctx.drawImage(image, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  if (!isDarkImage(imgData.data)) {
    return { canvas, inverted: false };
  }

  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  ctx.putImageData(imgData, 0, 0);
  return { canvas, inverted: true };
}

/**
 * Second OCR pass preprocessor: enlarges by `scale` (default 2x),
 * inverts if dark-mode, converts to grayscale, and stretches contrast.
 */
export function prepareHighContrastCanvasForOcr(
  image: HTMLImageElement,
  scale = 2
): HTMLCanvasElement {
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D canvas context");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const dark = isDarkImage(d);

  for (let i = 0; i < d.length; i += 4) {
    let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (dark) lum = 255 - lum;
    // Contrast stretch: crush <55 to 0, >205 to 255
    const stretched = Math.max(0, Math.min(255, ((lum - 55) * 255) / 150));
    d[i] = stretched;
    d[i + 1] = stretched;
    d[i + 2] = stretched;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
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
