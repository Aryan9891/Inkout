import { detectSensitiveText, type Detection } from "./detectors";

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord {
  text: string;
  bbox: OcrBbox;
}

export interface OcrLine {
  words: OcrWord[];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MappedDetection extends Detection {
  rect: Rect;
  selected: boolean;
}

interface IndexedWord {
  word: OcrWord;
  start: number;
  end: number;
}

/**
 * Pads a bounding box slightly beyond the word box so character edges
 * and ascenders/descenders on tilted images are fully covered.
 */
export function padBox(
  bbox: OcrBbox,
  imageWidth: number,
  imageHeight: number
): Rect {
  const rawW = Math.max(1, bbox.x1 - bbox.x0);
  const rawH = Math.max(1, bbox.y1 - bbox.y0);
  const padX = Math.max(6, Math.round(rawH * 0.25));
  const padY = Math.max(5, Math.round(rawH * 0.25));

  const x0 = Math.max(0, Math.floor(bbox.x0 - padX));
  const y0 = Math.max(0, Math.floor(bbox.y0 - padY));
  const x1 = Math.min(imageWidth, Math.ceil(bbox.x1 + padX));
  const y1 = Math.min(imageHeight, Math.ceil(bbox.y1 + padY));

  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0),
    height: Math.max(1, y1 - y0),
  };
}

export function scaleOcrLines(lines: OcrLine[], scale: number): OcrLine[] {
  if (scale === 1) return lines;
  return lines.map((line) => ({
    words: line.words.map((w) => ({
      text: w.text,
      bbox: {
        x0: w.bbox.x0 / scale,
        y0: w.bbox.y0 / scale,
        x1: w.bbox.x1 / scale,
        y1: w.bbox.y1 / scale,
      },
    })),
  }));
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  const xOverlap = Math.max(
    0,
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  );
  const yOverlap = Math.max(
    0,
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  );
  const inter = xOverlap * yOverlap;
  if (inter === 0) return false;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return inter / Math.max(1, minArea) > 0.35;
}

/**
 * Merges detections from a primary OCR pass and a secondary pass,
 * avoiding duplicates when bounding boxes overlap or values match.
 */
export function mergeMappedDetections(
  primary: MappedDetection[],
  secondary: MappedDetection[]
): MappedDetection[] {
  const merged = [...primary];
  for (const cand of secondary) {
    const normCand = cand.value.replace(/[\s-]/g, "").toLowerCase();
    const matchIdx = merged.findIndex(
      (existing) =>
        rectsOverlap(existing.rect, cand.rect) ||
        (existing.kind === cand.kind &&
          existing.value.replace(/[\s-]/g, "").toLowerCase() === normCand)
    );
    if (matchIdx === -1) {
      merged.push({ ...cand, id: `${cand.id}-p2` });
    } else if (
      merged[matchIdx].kind === cand.kind &&
      cand.value.length > merged[matchIdx].value.length
    ) {
      // Prefer the longer match (e.g. "dev.test@ibl" over partial "test@ibl")
      merged[matchIdx] = { ...cand, id: `${cand.id}-p2` };
    }
  }
  return merged;
}

/**
 * Reconstructs line text with exact character offsets for each OCR word,
 * runs deterministic detectors, and maps each detection to a padded Rect.
 */
export function mapOcrLinesToDetections(
  lines: OcrLine[],
  imageWidth: number,
  imageHeight: number
): { fullText: string; detections: MappedDetection[] } {
  const indexedWords: IndexedWord[] = [];
  const lineStrings: string[] = [];
  let cursor = 0;

  for (const line of lines) {
    const cleanWords = line.words.filter((w) => w.text.trim().length > 0);
    if (cleanWords.length === 0) continue;

    const parts: string[] = [];
    for (let i = 0; i < cleanWords.length; i++) {
      const w = cleanWords[i];
      if (i > 0) {
        parts.push(" ");
        cursor += 1;
      }
      const start = cursor;
      const end = start + w.text.length;
      indexedWords.push({ word: w, start, end });
      parts.push(w.text);
      cursor = end;
    }
    lineStrings.push(parts.join(""));
    cursor += 1; // for '\n'
  }

  const fullText = lineStrings.join("\n");
  const rawDetections = detectSensitiveText(fullText);

  const detections: MappedDetection[] = [];
  for (const det of rawDetections) {
    const overlapping = indexedWords.filter(
      (iw) => iw.start < det.end && iw.end > det.start
    );
    if (overlapping.length === 0) continue;

    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;

    for (const iw of overlapping) {
      x0 = Math.min(x0, iw.word.bbox.x0);
      y0 = Math.min(y0, iw.word.bbox.y0);
      x1 = Math.max(x1, iw.word.bbox.x1);
      y1 = Math.max(y1, iw.word.bbox.y1);
    }

    detections.push({
      ...det,
      rect: padBox({ x0, y0, x1, y1 }, imageWidth, imageHeight),
      selected: det.selectedByDefault,
    });
  }

  return { fullText, detections };
}
