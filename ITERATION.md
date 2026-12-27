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

