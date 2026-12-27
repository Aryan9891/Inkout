# Inkout — Devpost Submission Draft

## Tagline
Hide Aadhaar, PAN, phone, email, and UPI IDs in screenshots and ID photos right in your browser—without uploading your image.

## What It Does
Inkout is a browser-only redaction desk for screenshots and ID photos:
1. Drop, paste (`Ctrl+V`), pick an image, or open a built-in fictional `SAMPLE` (no login).
2. Run **Tesseract.js** OCR locally in a Web Worker (OCR uses Tesseract's neural network). Your image is never uploaded (`0` POST requests verified in Chrome DevTools).
3. Detect **Aadhaar** (with Verhoeff checksum), **PAN**, **Indian phone numbers**, **emails**, and **UPI IDs** using plain rules in TypeScript—not a language model.
4. Toggle any finding on/off, or draw manual black boxes by mouse, touch, or keyboard.
5. Export a **flattened PNG** (solid `#000000` pixels, no layers, no EXIF/metadata).
6. Run **"Try to break it"**: verifies 100% of pixels in every selected box are solid black and re-runs OCR + detectors on the exported PNG. If anything is still readable, click **Cover these** to cover it, re-export, and re-check.

## What's Distinctive
- **Zero-upload privacy:** Your image stays in browser memory (`blob:` / `data:` URLs and HTML5 `<canvas>`).
- **Honest Aadhaar handling:** A 12-digit number that passes Verhoeff is labeled `Aadhaar`; a 12-digit number that fails Verhoeff is still shown as **`possible Aadhaar, check it`** and selected by default in case OCR misread a digit.
- **"Try to break it" + "Cover these":** Instead of blindly trusting OCR, Inkout checks both the raw exported pixels and a fresh OCR re-scan on the exported PNG, and lets you cover anything the re-scan still reads in one click.
- **Redaction desk aesthetic:** Paper white (`#FAF9F5`), solid black ink bars that roll across the text, one warning colour (`#C83E2B`), monospace values, keyboard-accessible, and responsive down to `360px`.

## What Testing Changed (From `ITERATION.md`)
Real testing shaped the build at every step:
1. **Verhoeff test fixture bug:** Unit tests caught an incorrect check digit in our initial test fixture (`234567890125` → `234567890124`).
2. **Dark-mode OCR miss caught by "Try to break it":** On `sample-dark.png`, Pass 1 OCR misread `0` as `@` in `+91 87654 32109` (`321@9`), leaving the phone number unredacted. When we clicked Export PNG, **"Try to break it"** re-scanned the exported PNG and flagged `Still readable in exported PNG (1): Phone: +91 87654 32109`.
3. **One-click "Cover these" + upfront export warning:** Because "Try to break it" caught a real miss, we added a **Cover these** button to box, re-export, and re-check remaining findings, plus a permanent reminder next to Export PNG: *"OCR can miss text. Look over the image and draw a box on anything left."*
4. **Second OCR pass (2x enlarged, high-contrast) benchmark:** Tested Pass 1 vs Pass 1 + Pass 2 across 4 dark-mode images (`sample-dark.png` + 3 new dark-mode images). Pass 2 fixed the missed phone on `sample-dark.png` (`+591ms`) and fixed a split UPI ID on `dark-c.png` (`dev. test@ibl` → `dev.test@ibl`, `+260ms`), leading us to update `mergeMappedDetections` to prefer longer same-kind matches.

## Friend Testing (28 Dec 2026)
> **[Reserved for tomorrow morning's friend testing]**  
> *Space left intentionally blank. Real tester feedback and fixes will be added after testing.*

## Limits
- **Inkout never claims an image is "safe."**
- OCR can miss small, tilted, blurry, low-contrast, stylized, or handwritten text.
- Neither the initial two-pass OCR nor **"Try to break it"** guarantees catching every sensitive detail. Users should always inspect the image and draw manual boxes over anything left.

## My Role
- **Solo student developer & designer** (Aryan Sachin, `Aryan9891`).
- Designed the product flow and redaction desk UI, wrote and tested the deterministic detectors and canvas export/verification logic, ran the browser sample tests, and documented every failure and fix in `ITERATION.md`.
- **AI coding tools used:** Used AI coding assistants (Antigravity / Gemini) for scaffolding, unit test drafting, browser QA automation, and documentation drafting.
- **Libraries credited:** Next.js, React, Tesseract.js, Tailwind CSS, TypeScript, Vitest, ESLint.
