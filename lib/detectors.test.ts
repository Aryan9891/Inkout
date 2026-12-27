import { describe, expect, it } from "vitest";
import { detectSensitiveText, verifyVerhoeff } from "./detectors";

describe("verifyVerhoeff", () => {
  it("validates known Verhoeff-valid 12-digit numbers", () => {
    // 23456789012 + Verhoeff check digit (4)
    expect(verifyVerhoeff("234567890124")).toBe(true);
    expect(verifyVerhoeff("499118665246")).toBe(true);
  });

  it("rejects numbers with a single-digit error or transposition", () => {
    expect(verifyVerhoeff("234567890125")).toBe(false);
    expect(verifyVerhoeff("234567890214")).toBe(false);
    expect(verifyVerhoeff("notdigits")).toBe(false);
  });
});

describe("detectSensitiveText", () => {
  it("detects valid Aadhaar with spaces, hyphens, or no separators", () => {
    const r1 = detectSensitiveText("Aadhaar: 2345 6789 0124");
    expect(r1).toHaveLength(1);
    expect(r1[0]).toMatchObject({
      kind: "aadhaar",
      label: "Aadhaar",
      value: "2345 6789 0124",
      selectedByDefault: true,
    });

    const r2 = detectSensitiveText("ID 4991-1866-5246 issued");
    expect(r2).toHaveLength(1);
    expect(r2[0].kind).toBe("aadhaar");
  });

  it("flags 12-digit number failing Verhoeff as 'possible Aadhaar, check it' selected by default", () => {
    const res = detectSensitiveText("Aadhaar maybe 2345 6789 0129");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      kind: "possible_aadhaar",
      label: "possible Aadhaar, check it",
      value: "2345 6789 0129",
      selectedByDefault: true,
    });
  });

  it("does not match 13+ digit account numbers as Aadhaar", () => {
    const res = detectSensitiveText("Account: 12345678901234");
    expect(res).toHaveLength(0);
  });

  it("detects PAN and avoids lowercase/short false positives", () => {
    const res = detectSensitiveText("PAN: ABCDE1234F");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      kind: "pan",
      value: "ABCDE1234F",
      selectedByDefault: true,
    });

    expect(detectSensitiveText("HELLO12345")).toHaveLength(0);
    expect(detectSensitiveText("ABCD1234F")).toHaveLength(0);
  });

  it("detects Indian phone numbers in common formats and ignores non-Indian 10-digit numbers", () => {
    const res = detectSensitiveText(
      "Call +91 98765 43210 or 09123456789 or 8765432109"
    );
    expect(res.map((d) => d.kind)).toEqual(["phone", "phone", "phone"]);
    expect(res.map((d) => d.value)).toEqual([
      "+91 98765 43210",
      "09123456789",
      "8765432109",
    ]);

    // Starts with 5 -> not a valid Indian mobile number
    expect(detectSensitiveText("Order ref 5123456789")).toHaveLength(0);
  });

  it("detects emails and UPI IDs distinctly without overlap", () => {
    const res = detectSensitiveText(
      "Mail me at arjun.verma@example.co.in or pay arjun99@okicici"
    );
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({
      kind: "email",
      value: "arjun.verma@example.co.in",
    });
    expect(res[1]).toMatchObject({
      kind: "upi",
      value: "arjun99@okicici",
    });
  });

  it("handles phone-based UPI ID as a single UPI detection without duplicate phone overlap", () => {
    const res = detectSensitiveText("UPI: 9876543210@ybl");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      kind: "upi",
      value: "9876543210@ybl",
    });
  });

  it("avoids false positives on CSS at-rules or plain words", () => {
    expect(detectSensitiveText("@media screen and (max-width: 360px)")).toHaveLength(0);
    expect(detectSensitiveText("Invoice #2026 for ₹1,200 paid.")).toHaveLength(0);
  });
});
