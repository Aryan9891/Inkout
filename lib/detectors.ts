export type DetectionKind =
  | "aadhaar"
  | "possible_aadhaar"
  | "pan"
  | "phone"
  | "email"
  | "upi";

export interface Detection {
  id: string;
  kind: DetectionKind;
  label: string;
  value: string;
  start: number;
  end: number;
  selectedByDefault: boolean;
  reason?: string;
}

// Verhoeff algorithm tables (standard base-10 check digit)
const VERHOEFF_D: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function verifyVerhoeff(numStr: string): boolean {
  if (!/^\d+$/.test(numStr)) return false;
  let c = 0;
  const digits = numStr.split("").reverse();
  for (let i = 0; i < digits.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][Number(digits[i])]];
  }
  return c === 0;
}

const KNOWN_UPI_HANDLES = new Set([
  "okaxis",
  "okhdfcbank",
  "okicici",
  "oksbi",
  "ybl",
  "ibl",
  "axl",
  "paytm",
  "ptyes",
  "ptaxis",
  "pthdfc",
  "ptsbi",
  "upi",
  "apl",
  "rapl",
  "icici",
  "hdfcbank",
  "sbi",
  "axisbank",
  "kotak",
  "indus",
  "yesbank",
  "federal",
  "bob",
  "pnb",
  "idfcbank",
  "barodampay",
  "airtel",
  "jio",
  "freecharge",
  "slice",
  "jupiteraxis",
  "fam",
  "ikwik",
]);

interface RawMatch {
  kind: DetectionKind;
  label: string;
  value: string;
  start: number;
  end: number;
  priority: number;
  selectedByDefault: boolean;
  reason?: string;
}

export function detectSensitiveText(text: string): Detection[] {
  const candidates: RawMatch[] = [];

  // 1. Aadhaar (12 digits, optionally grouped 4-4-4 with spaces or hyphens)
  const aadhaarRe = /(?<!\d)(\d{4}[ -]?\d{4}[ -]?\d{4})(?!\d)/g;
  for (const m of text.matchAll(aadhaarRe)) {
    const value = m[1];
    const start = m.index ?? 0;
    const end = start + value.length;
    const digits = value.replace(/[ -]/g, "");
    const validVerhoeff = verifyVerhoeff(digits);
    const validPrefix = !/^[01]/.test(digits);

    if (validVerhoeff && validPrefix) {
      candidates.push({
        kind: "aadhaar",
        label: "Aadhaar",
        value,
        start,
        end,
        priority: 100,
        selectedByDefault: true,
        reason: "Verhoeff checksum valid",
      });
    } else {
      candidates.push({
        kind: "possible_aadhaar",
        label: "possible Aadhaar, check it",
        value,
        start,
        end,
        priority: 95,
        selectedByDefault: true,
        reason: validVerhoeff
          ? "Starts with 0 or 1 (possible OCR misread)"
          : "Verhoeff checksum failed (possible OCR misread)",
      });
    }
  }

  // 2. PAN (5 uppercase letters + 4 digits + 1 uppercase letter)
  const panRe = /(?<![A-Z0-9])([A-Z]{5}\d{4}[A-Z])(?![A-Z0-9])/g;
  for (const m of text.matchAll(panRe)) {
    const value = m[1];
    const start = m.index ?? 0;
    candidates.push({
      kind: "pan",
      label: "PAN",
      value,
      start,
      end: start + value.length,
      priority: 90,
      selectedByDefault: true,
    });
  }

  // 3. Email (must have a dot + 2+ letter TLD after @)
  const emailRe =
    /(?<![A-Za-z0-9._%+-])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})(?![A-Za-z0-9._%+-])/g;
  for (const m of text.matchAll(emailRe)) {
    const value = m[1];
    const start = m.index ?? 0;
    candidates.push({
      kind: "email",
      label: "Email",
      value,
      start,
      end: start + value.length,
      priority: 85,
      selectedByDefault: true,
    });
  }

  // 4. UPI ID (local@handle with NO dot in handle; known handle or alphanumeric VPA)
  const upiRe =
    /(?<![A-Za-z0-9._%+-/])([A-Za-z0-9._-]{2,}@([A-Za-z]{2,}[A-Za-z0-9]*))(?![A-Za-z0-9._-])/g;
  for (const m of text.matchAll(upiRe)) {
    const value = m[1];
    const handle = m[2].toLowerCase();
    const start = m.index ?? 0;
    const end = start + value.length;

    // Skip if immediately followed by a dot (it's part of an email domain)
    if (text[end] === ".") continue;

    // Require either a known UPI handle or >= 3 chars in handle to cut false positives
    if (!KNOWN_UPI_HANDLES.has(handle) && handle.length < 3) continue;

    candidates.push({
      kind: "upi",
      label: "UPI ID",
      value,
      start,
      end,
      priority: 88,
      selectedByDefault: true,
      reason: KNOWN_UPI_HANDLES.has(handle)
        ? `Known handle @${handle}`
        : "VPA pattern",
    });
  }

  // 5. Indian Phone (+91 / 91 / 0 optional prefix + 10 digits starting with 6-9)
  const phoneRe =
    /(?<!\d)((?:\+91[\s-]?|91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}|(?:\+91[\s-]?|91[\s-]?|0)?[6-9]\d{9})(?!\d)/g;
  for (const m of text.matchAll(phoneRe)) {
    const value = m[1];
    const start = m.index ?? 0;
    const end = start + value.length;
    candidates.push({
      kind: "phone",
      label: "Phone",
      value,
      start,
      end,
      priority: 75,
      selectedByDefault: true,
    });
  }

  // Resolve overlaps: higher priority first, then longer span, then earlier start
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const accepted: RawMatch[] = [];
  for (const cand of candidates) {
    const overlaps = accepted.some(
      (acc) => cand.start < acc.end && cand.end > acc.start
    );
    if (!overlaps) {
      accepted.push(cand);
    }
  }

  // Sort in reading order
  accepted.sort((a, b) => a.start - b.start);

  return accepted.map((m, idx) => ({
    id: `det-${idx}-${m.kind}-${m.start}`,
    kind: m.kind,
    label: m.label,
    value: m.value,
    start: m.start,
    end: m.end,
    selectedByDefault: m.selectedByDefault,
    reason: m.reason,
  }));
}
