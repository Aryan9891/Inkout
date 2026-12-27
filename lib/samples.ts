export interface SampleSpec {
  id: "clean" | "small" | "tilted" | "dark" | "blurry";
  name: string;
  description: string;
  expectedValues: string[];
}

export const SAMPLE_SPECS: SampleSpec[] = [
  {
    id: "clean",
    name: "Clean ID",
    description: "Crisp fictional card with Aadhaar, PAN, phone, email, UPI",
    expectedValues: [
      "2345 6789 0124",
      "ABCDE1234F",
      "+91 98765 43210",
      "arjun.mehta@example.in",
      "arjun99@okicici",
    ],
  },
  {
    id: "small",
    name: "Small text",
    description: "Compact receipt text with UPI, phone, and email",
    expectedValues: ["priya.nair@ybl", "9123456789", "priya@example.com"],
  },
  {
    id: "tilted",
    name: "Tilted scan",
    description: "Rotated 4.5 deg card with Aadhaar and PAN",
    expectedValues: ["4991 1866 5246", "PQRST5678K"],
  },
  {
    id: "dark",
    name: "Dark mode",
    description: "Dark screenshot with phone, UPI, and email",
    expectedValues: ["+91 87654 32109", "rohan@paytm", "rohan.dev@example.org"],
  },
  {
    id: "blurry",
    name: "Blurry photo",
    description: "Soft-focus ID with Aadhaar and PAN",
    expectedValues: ["2345 6789 0124", "LMNOP9876Q"],
  },
];

/**
 * Draws a fictional SAMPLE PNG onto an offscreen canvas and returns a Data URL.
 * All numbers, names, and handles are synthetic test fixtures.
 */
export function renderSampleDataUrl(id: SampleSpec["id"]): string {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 540;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const isDark = id === "dark";
  ctx.fillStyle = isDark ? "#141416" : "#FAF9F5";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Border
  ctx.strokeStyle = isDark ? "#3f3f46" : "#111111";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

  const ink = isDark ? "#F4F4F5" : "#111111";
  const muted = isDark ? "#A1A1AA" : "#555555";

  ctx.save();
  if (id === "tilted") {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((4.5 * Math.PI) / 180);
    ctx.translate(-canvas.width / 2, -canvas.height / 2);
  }
  if (id === "blurry") {
    ctx.filter = "blur(1.1px)";
  }

  // Watermark stamp
  ctx.fillStyle = "#C83E2B";
  ctx.font = "bold 20px monospace";
  ctx.fillText("SAMPLE — FICTIONAL DATA", 52, 70);

  ctx.fillStyle = muted;
  ctx.font = "16px sans-serif";
  ctx.fillText("INKOUT TEST FIXTURE", 52, 98);

  ctx.fillStyle = ink;

  if (id === "clean") {
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("Name: Arjun Mehta", 52, 155);
    ctx.font = "24px monospace";
    ctx.fillText("Aadhaar: 2345 6789 0124", 52, 215);
    ctx.fillText("PAN: ABCDE1234F", 52, 270);
    ctx.fillText("Phone: +91 98765 43210", 52, 325);
    ctx.fillText("Email: arjun.mehta@example.in", 52, 380);
    ctx.fillText("UPI: arjun99@okicici", 52, 435);
  } else if (id === "small") {
    ctx.font = "15px monospace";
    ctx.fillText("Receipt #8841 — Fictional Store", 52, 155);
    ctx.fillText("Paid via UPI: priya.nair@ybl", 52, 195);
    ctx.fillText("Customer Phone: 9123456789", 52, 235);
    ctx.fillText("Receipt Email: priya@example.com", 52, 275);
    ctx.fillText("Amount: INR 450.00", 52, 315);
  } else if (id === "tilted") {
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("Name: Kavya Rao", 70, 175);
    ctx.font = "26px monospace";
    ctx.fillText("Aadhaar: 4991 1866 5246", 70, 240);
    ctx.fillText("PAN: PQRST5678K", 70, 305);
  } else if (id === "dark") {
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("Profile Settings (Dark)", 52, 155);
    ctx.font = "22px monospace";
    ctx.fillText("Mobile: +91 87654 32109", 52, 220);
    ctx.fillText("UPI ID: rohan@paytm", 52, 280);
    ctx.fillText("Email: rohan.dev@example.org", 52, 340);
  } else if (id === "blurry") {
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("Name: Meera Iyer", 52, 165);
    ctx.font = "25px monospace";
    ctx.fillText("Aadhaar: 2345 6789 0124", 52, 230);
    ctx.fillText("PAN: LMNOP9876Q", 52, 295);
  }

  ctx.restore();
  return canvas.toDataURL("image/png");
}
