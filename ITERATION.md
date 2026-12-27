# Inkout — Iteration Log

Started: 2026-12-27

This log records real problems found during development and testing, how they were discovered, what changed, and the before/after results.

---

## Entry 1: Initial Project Setup & Naming Constraint
- **Problem**: `npx create-next-app@latest .` inside `C:\Users\AryanSachin\Desktop\SV` failed because npm package names cannot contain capital letters (`SV`).
- **How found**: Direct CLI error during initial scaffolding.
- **What changed**: Scaffolded into `inkout/` (lowercase) and moved the template files up to the workspace root so `"name": "inkout"` is used while keeping the repo root clean.
- **Before**: `create-next-app` exited with code 1.
- **After**: Project scaffolded cleanly with Next.js 16, TypeScript, Tailwind CSS v4, `tesseract.js`, and `vitest`.

---

## Entry 2: Verhoeff Test Fixture Check Digit
- **Problem**: Initial unit tests for `verifyVerhoeff` failed on `"234567890125"`.
- **How found**: Running `npm test` (Vitest) after writing `lib/detectors.ts` and `lib/detectors.test.ts`.
- **What changed**: Verified the actual Verhoeff check digit for `"23456789012"` is `4` (`"234567890124"`), and updated the test fixture.
- **Before**: 3/10 tests failing due to bad expected check digit in test data.
- **After**: 10/10 detector tests passing.

---

## Entry 3: Synthetic Sample Testing & Dark-Mode OCR Failure
- **Problem**: Tested all 5 fictional `SAMPLE` images in Chrome (`tesseract.js@7.0.0`):
  - **Clean ID** (`sample-clean.png`): Found 5/5 (`2345 6789 0124`, `ABCDE1234F`, `+91 98765 43210`, `arjun.mehta@example.in`, `arjun99@okicici`). Missed: 0. Wrong: 0. Export + "Try to break it": 5 boxes (30,829 px) 100% solid black, 0 OCR matches remaining.
  - **Small text** (`sample-small.png`): Found 3/3 (`priya.nair@ybl` read with minor OCR typo as `priya.nain@ybl`, `9123456789`, `priya@example.com`). Missed: 0. Wrong: 1 character (`r` -> `n`), still detected and covered.
  - **Tilted scan** (`sample-tilted.png`, 4.5 deg): Found 2/2 (`4991 1866 5246`, `PQRST5678K`). Missed: 0. Wrong: 0. No character edges visible outside padded black bars. Export + "Try to break it": 2 boxes (16,692 px) 100% solid black, 0 OCR matches remaining.
  - **Blurry photo** (`sample-blurry.png`): Found 2/2 (`2345 6789 0124`, `LMNOP9876Q`). Missed: 0. Wrong: 0 (non-sensitive `Iyer` read as `lyer`).
  - **Dark mode** (`sample-dark.png`): Found 2/3 (`rohan@paytm`, `rohan.dev@example.org`). **Missed**: `+91 87654 32109` because Tesseract read `0` as `@` (`+91 87654 321@9`).
- **How found**: End-to-end browser test on `http://localhost:3000`.
- **What changed**: Added `isDarkImage` + `prepareCanvasForOcr` in `lib/redaction.ts` to invert dark-mode images before OCR.
- **Before**: Dark mode missed `+91 87654 32109` on initial scan.
- **After**: Re-testing Dark mode showed the initial scan still misread `0` as `@` in monospace, leaving `+91 87654 32109` unredacted — **and "Try to break it" caught it** on the exported PNG re-scan (`Still readable in exported PNG (1): Phone: +91 87654 32109`). Kept this honest failure documented: it proves why "Try to break it" and manual box drawing are essential and why Inkout never claims "safe".

---

## Entry 4: Network Privacy Verification
- **Problem**: Need proof that user images never leave the browser.
- **How found**: Inspected Chrome network requests during page load, Tesseract.js initialization, all 5 sample scans, and PNG export.
- **What changed**: Confirmed 0 `POST` requests and 0 image uploads; only `GET` requests to `localhost:3000` and `cdn.jsdelivr.net` (for `tesseract.js@v7.0.0` worker and WASM core).
- **Before**: Unverified assumption.
- **After**: Verified in real Chrome network log.

---

## Entry 5: "Cover these" Action + Export Warning Note
- **Problem**: When "Try to break it" found a readable item in the exported PNG, the user had to manually draw a box over it and re-export. Also, users need an upfront reminder next to Export PNG that OCR can miss text.
- **How found**: Reviewing the dark-mode failure where "Try to break it" caught `+91 87654 32109` after export.
- **What changed**:
  - Updated "Try to break it" to use `mapOcrLinesToDetections` on the exported PNG so remaining detections have exact padded bounding boxes.
  - Added a **"Cover these"** button when `ocrDetections.length > 0` that adds boxes for those findings and immediately re-exports and re-checks.
  - Added next to Export PNG: `"OCR can miss text. Look over the image and draw a box on anything left."`
  - Note: Neither the initial scan nor the re-check guarantees catching every miss.
- **Before**: Tested on `sample-clean.png` with `PAN: ABCDE1234F` unchecked -> "Try to break it" flagged `PAN: ABCDE1234F` (4 boxes, 27,279 px solid black, 1 OCR match remaining).
- **After**: Clicking **"Cover these"** added `Manual box #1` (`142×25`), re-exported, and re-checked -> 5 boxes (30,829 px) 100% solid black, 0 OCR matches remaining.

---

## Entry 6: Second OCR Pass (2x Enlarged, High-Contrast) on New Dark-Mode Images
- **Problem**: Pass 1 (`prepareCanvasForOcr`) still missed `+91 87654 32109` on `sample-dark.png` (`0` misread as `@`). Needed to test whether a second 2x enlarged, high-contrast OCR pass (`prepareHighContrastCanvasForOcr`) helps on **new** dark-mode images, and measure its extra time.
- **How found**: Tested Pass 1 + Pass 2 in Chrome on `sample-dark.png` and 3 new synthetic dark-mode images:
  - **`sample-dark.png`** (22px monospace, `#141416` bg):
    - Pass 1 (`340ms`): Found 2/3 (`rohan@paytm`, `rohan.dev@example.org`), **Missed** `+91 87654 32109` (read as `321@9`).
    - Pass 2 (`+591ms`): Found 3/3 (`+91 87654 32109` read cleanly).
  - **New Dark A** (`dark-a.png`, 15pt Segoe UI sans-serif, `#0f172a` bg):
    - Pass 1 (`183ms`): Found 3/3 (`4991 1866 5246`, `+91 98111 22334`, `ananya@okaxis`). Missed: 0. Wrong: 0.
    - Pass 2 (`+246ms`): Found 3/3.
  - **New Dark B** (`dark-b.png`, 13pt Arial low-contrast `#9ca3af` on `#121212` bg):
    - Pass 1 (`156ms`): Found 3/3 (`BNZAA2318J`, `kiran.rao@example.in`, `9876501234`). Missed: 0. Wrong: 0.
    - Pass 2 (`+319ms`): Found 3/3.
  - **New Dark C** (`dark-c.png`, 11pt Consolas 13px monospace, `#18181b` bg):
    - Pass 1 (`169ms`): Found 2 full + 1 **partial/wrong** (`dev. test@ibl` split by space -> matched only `test@ibl`, leaving `dev.` visible), plus `+91 70001 90002` and `2345 6789 0124`.
    - Pass 2 (`+260ms`): Read `dev.test@ibl` **cleanly** (3/3 full matches).
- **What changed**: Kept Pass 2 (2x enlarged high-contrast) and updated `mergeMappedDetections` so that when Pass 2 finds a longer same-kind match overlapping a shorter Pass 1 partial match (e.g. `dev.test@ibl` vs `test@ibl`), the longer match replaces the shorter one.
- **Before**: Pass 1 alone missed `+91 87654 32109` on `sample-dark.png` and partially missed `dev.test@ibl` on `dark-c.png`.
- **After**: Pass 1 + Pass 2 caught 3/3 on all 4 dark-mode images (0 missed, 0 wrong), at a cost of **+246ms to +591ms** extra OCR time per image.


