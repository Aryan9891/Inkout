import { describe, expect, it } from "vitest";
import {
  mapOcrLinesToDetections,
  mergeMappedDetections,
  padBox,
} from "./ocrMapping";
import { verifyExportedPixels, isDarkImage } from "./redaction";

describe("padBox", () => {
  it("pads bounding boxes beyond word edges and clamps to image bounds", () => {
    const padded = padBox({ x0: 2, y0: 3, x1: 100, y1: 23 }, 104, 50);
    expect(padded.x).toBe(0);
    expect(padded.y).toBe(0);
    expect(padded.width).toBe(104);
    expect(padded.height).toBe(28);
  });
});

describe("mapOcrLinesToDetections", () => {
  it("maps multi-word Aadhaar and PAN detections back to combined padded rects", () => {
    const { detections } = mapOcrLinesToDetections(
      [
        {
          words: [
            { text: "Aadhaar:", bbox: { x0: 10, y0: 10, x1: 80, y1: 30 } },
            { text: "2345", bbox: { x0: 90, y0: 10, x1: 130, y1: 30 } },
            { text: "6789", bbox: { x0: 140, y0: 10, x1: 180, y1: 30 } },
            { text: "0124", bbox: { x0: 190, y0: 10, x1: 230, y1: 30 } },
          ],
        },
        {
          words: [
            { text: "PAN", bbox: { x0: 10, y0: 50, x1: 50, y1: 70 } },
            { text: "ABCDE1234F", bbox: { x0: 60, y0: 50, x1: 180, y1: 70 } },
          ],
        },
      ],
      400,
      200
    );

    expect(detections).toHaveLength(2);
    expect(detections[0].kind).toBe("aadhaar");
    expect(detections[0].rect.x).toBeLessThan(90);
    expect(detections[0].rect.x + detections[0].rect.width).toBeGreaterThan(230);
    expect(detections[1].kind).toBe("pan");
    expect(detections[1].selected).toBe(true);
  });
});

describe("verifyExportedPixels", () => {
  it("confirms solid black pixels inside boxes and flags any non-black pixel", () => {
    const width = 10;
    const height = 10;
    const rgba = new Uint8ClampedArray(width * height * 4);
    // Fill white
    rgba.fill(255);

    // Paint box (2,2,4,4) solid black (0,0,0,255)
    for (let y = 2; y < 6; y++) {
      for (let x = 2; x < 6; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 255;
      }
    }

    const ok = verifyExportedPixels(rgba, width, height, [
      { x: 2, y: 2, width: 4, height: 4 },
    ]);
    expect(ok.allBoxesSolidBlack).toBe(true);
    expect(ok.checkedPixels).toBe(16);
    expect(ok.nonBlackPixels).toBe(0);

    // Corrupt one pixel inside the box
    const badIdx = (3 * width + 3) * 4;
    rgba[badIdx] = 12;
    const fail = verifyExportedPixels(rgba, width, height, [
      { x: 2, y: 2, width: 4, height: 4 },
    ]);
    expect(fail.allBoxesSolidBlack).toBe(false);
    expect(fail.nonBlackPixels).toBe(1);
  });
});

describe("isDarkImage", () => {
  it("detects dark-mode vs light-mode pixel buffers", () => {
    const dark = new Uint8ClampedArray(100 * 4);
    for (let i = 0; i < dark.length; i += 4) {
      dark[i] = 20;
      dark[i + 1] = 20;
      dark[i + 2] = 22;
      dark[i + 3] = 255;
    }
    expect(isDarkImage(dark)).toBe(true);

    const light = new Uint8ClampedArray(100 * 4);
    light.fill(250);
    expect(isDarkImage(light)).toBe(false);
  });
});

describe("mergeMappedDetections", () => {
  it("replaces a shorter overlapping partial match with a longer same-kind match", () => {
    const p1 = mapOcrLinesToDetections(
      [
        {
          words: [
            { text: "dev.", bbox: { x0: 10, y0: 10, x1: 40, y1: 25 } },
            { text: "test@ibl", bbox: { x0: 44, y0: 10, x1: 110, y1: 25 } },
          ],
        },
      ],
      300,
      100
    ).detections;
    const p2 = mapOcrLinesToDetections(
      [
        {
          words: [
            { text: "dev.test@ibl", bbox: { x0: 10, y0: 10, x1: 110, y1: 25 } },
          ],
        },
      ],
      300,
      100
    ).detections;

    const merged = mergeMappedDetections(p1, p2);
    expect(merged).toHaveLength(1);
    expect(merged[0].value).toBe("dev.test@ibl");
  });
});
