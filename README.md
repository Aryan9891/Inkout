# Inkout

**Browser-only redaction desk for screenshots and ID photos.**  
*Your image is not uploaded.* Everything runs locally in your browser.

Live app: https://inkout-inky.vercel.app

---

## Problem

People share screenshots of payment receipts, chat messages, and ID photos without hiding private details like Aadhaar numbers, PANs, phone numbers, emails, or UPI IDs. Online tools often ask you to upload those sensitive images to a server first.

## How It Works

1. **Open an image locally** — Drag and drop, paste (`Ctrl+V`), pick a file, or open one of the built-in fictional `SAMPLE` images (no login required).
2. **Two-pass browser OCR** — [Tesseract.js](https://github.com/naptha/tesseract.js) runs in a Web Worker inside your browser using Tesseract's neural network (LSTM). Only the English language data is fetched from jsDelivr CDN; your image never leaves your device (verified in Chrome DevTools: `0` POST requests, `0` image uploads).
   - **Pass 1:** Standard scan (auto-inverts dark-mode images so Tesseract sees dark text on light paper).
   - **Pass 2:** Enlarged (`2x`), high-contrast grayscale scan merged with Pass 1 (preferring longer matches when Pass 1 splits a token).
3. **Plain-rule detectors** — Deterministic TypeScript regex and checksum rules (not a language model) find sensitive values and map them back to padded bounding boxes.
4. **Review & draw by hand** — Toggle any detected item on or off, or draw manual black boxes by mouse, touch, or keyboard (`+ Box (keyboard)` + nudge/resize controls).
5. **Export flattened PNG** — Paints solid `#000000` pixels onto a fresh HTML5 `<canvas>` and exports a flattened PNG with no layers and no EXIF/metadata.
6. **"Try to break it"** — Verifies 100% of pixels inside every selected box are solid black `(0, 0, 0, 255)`, then re-runs Tesseract.js + all detectors on the exported PNG. If anything is still readable, a **Cover these** button adds boxes for those findings, re-exports, and re-checks.

## Detectors (Plain Rules, Not a Language Model)

- **Aadhaar:** 12-digit numbers (spaces, hyphens, or unspaced) validated with the **Verhoeff checksum**. If a 12-digit number fails Verhoeff (or starts with `0`/`1`), it is still flagged as **`possible Aadhaar, check it`** and selected for redaction by default in case OCR misread a digit.
- **PAN:** `ABCDE1234F` (`[A-Z]{5}\d{4}[A-Z]`).
- **Indian phone:** 10-digit mobile numbers starting with `6–9`, with optional `+91`, `91`, or `0` prefix.
- **Email:** Standard `local@domain.tld` addresses.
- **UPI ID:** `name@handle` Virtual Payment Addresses (known handles like `@okicici`, `@ybl`, `@paytm`, `@ibl`, `@okaxis`, etc.), kept distinct from emails.

## How to Run Locally

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # Run Vitest unit tests (15 tests)
npm run build    # Production build
```

## Testing Results

### Unit Tests (`npm test`)
- **15/15 passing** across [lib/detectors.test.ts](file:///C:/Users/AryanSachin/Desktop/SV/lib/detectors.test.ts) and [lib/ocrMapping.test.ts](file:///C:/Users/AryanSachin/Desktop/SV/lib/ocrMapping.test.ts): Verhoeff valid/invalid/transposed digits, `"possible Aadhaar, check it"` default selection, PAN, phone, email, UPI vs email separation, false-positive guards (13+ digit numbers, CSS `@media`, non-Indian prefixes), box padding, pixel verification, dark-image detection, and longer-match merging.

### Built-in Fictional `SAMPLE` Images (Chrome, `tesseract.js@7.0.0`)
| Sample | Found | Missed | Wrong / Notes | Export + "Try to break it" |
|---|---|---|---|---|
| **Clean ID** | 5/5 | 0 | 0 | 5 boxes (30,829 px) 100% black, 0 OCR matches remaining |
| **Small text** | 3/3 | 0 | `priya.nair@ybl` read as `priya.nain@ybl` (still caught & covered) | — |
| **Tilted scan (4.5°)** | 2/2 | 0 | 0; no character edges peeking out | 2 boxes (16,692 px) 100% black, 0 OCR matches remaining |
| **Blurry photo** | 2/2 | 0 | Non-sensitive `Iyer` read as `lyer` | — |
| **Dark mode** (Pass 1 only) | 2/3 | 1 (`+91 87654 32109`) | `0` read as `@` (`321@9`) | **"Try to break it"** caught `Phone: +91 87654 32109` on re-scan |

### Dark-Mode 2nd Pass Benchmark (Only 4 Images Tested)
*Note: The dark-mode test covers **only 4 synthetic images**.*

| Image | Pass 1 (ms) | Pass 2 +ms | Before (Pass 1 only) | After (Pass 1 + Pass 2) |
|---|---|---|---|---|
| `sample-dark.png` (22px mono) | 340ms | +591ms | 2/3 (missed `+91 87654 32109`) | **3/3** |
| `dark-a.png` (15pt Segoe UI) | 183ms | +246ms | 3/3 | **3/3** |
| `dark-b.png` (13pt Arial, muted `#9ca3af`) | 156ms | +319ms | 3/3 | **3/3** |
| `dark-c.png` (11pt Consolas 13px) | 169ms | +260ms | 2 full + 1 partial (`test@ibl`, left `dev.` visible) | **3/3** (`dev.test@ibl` full match) |

### Friend Testing
> **[Reserved for tomorrow morning's friend testing — 28 Dec 2026]**  
> *Space left intentionally blank. Real feedback, bugs found, and fixes will be added after testing.*

## Limits

- **Inkout never claims an image is "safe."**
- OCR can miss small, tilted, blurry, low-contrast, stylized, or handwritten text.
- Neither the initial two-pass OCR scan nor the **"Try to break it"** re-scan guarantees catching every sensitive detail.
- Always look over the image yourself and draw a box by hand on anything left before sharing.

## Credits

### Libraries
- [Next.js](https://nextjs.org/) (`16.5.3`) — App Router framework
- [React](https://react.dev/) & `react-dom` (`19.3.1`) — UI rendering
- [Tesseract.js](https://github.com/naptha/tesseract.js) (`7.0.0`) — In-browser WASM OCR
- [Tailwind CSS](https://tailwindcss.com/) (`4.3.3`) & `@tailwindcss/turbopack` — Styling
- [TypeScript](https://www.typescriptlang.org/) (`^5`) — Type checking
- [Vitest](https://vitest.dev/) (`^3.2.4`) — Unit testing
- [ESLint](https://eslint.org/) & `eslint-config-next` — Linting

### AI Coding Tools
- Built with assistance from AI coding tools (Antigravity / Gemini) for scaffolding, test generation, browser QA automation, and documentation drafting, with all code reviewed, tested, and iterated by the author.
