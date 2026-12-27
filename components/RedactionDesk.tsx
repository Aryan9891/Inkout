"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createWorker, type Worker } from "tesseract.js";
import { detectSensitiveText } from "@/lib/detectors";
import {
  mapOcrLinesToDetections,
  mergeMappedDetections,
  scaleOcrLines,
  type MappedDetection,
  type OcrLine,
  type Rect,
} from "@/lib/ocrMapping";
import {
  exportFlattenedPng,
  prepareCanvasForOcr,
  prepareHighContrastCanvasForOcr,
  verifyExportedPixels,
  type PixelVerificationResult,
} from "@/lib/redaction";
import { renderSampleDataUrl, SAMPLE_SPECS, type SampleSpec } from "@/lib/samples";

interface ManualBox {
  id: string;
  rect: Rect;
  selected: boolean;
}

interface BreakTestResult {
  pixelCheck: PixelVerificationResult;
  ocrDetections: MappedDetection[];
  ocrWordCount: number;
  rawText: string;
  exportedUrl: string;
}

export default function RedactionDesk() {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>("document.png");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  );

  const [ocrStatus, setOcrStatus] = useState<string>("Idle");
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [rawOcrText, setRawOcrText] = useState<string>("");

  const [detections, setDetections] = useState<MappedDetection[]>([]);
  const [manualBoxes, setManualBoxes] = useState<ManualBox[]>([]);
  const [drawMode, setDrawMode] = useState<boolean>(false);
  const [draftRect, setDraftRect] = useState<Rect | null>(null);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [breakResult, setBreakResult] = useState<BreakTestResult | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const exportedUrlRef = useRef<string | null>(null);

  const getWorker = useCallback(async (): Promise<Worker> => {
    if (workerRef.current) return workerRef.current;
    setOcrStatus("Loading Tesseract.js English model (runs locally)...");
    const worker = await createWorker("eng", undefined, {
      logger: (m) => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          setOcrProgress(Math.round(m.progress * 100));
        }
      },
    });
    workerRef.current = worker;
    return worker;
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (activeUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
      if (exportedUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(exportedUrlRef.current);
      }
    };
  }, []);

  const extractLinesFromData = (data: unknown): OcrLine[] => {
    const page = data as {
      blocks?: Array<{
        paragraphs?: Array<{
          lines?: Array<{
            words?: Array<{
              text: string;
              bbox: { x0: number; y0: number; x1: number; y1: number };
            }>;
          }>;
        }>;
      }> | null;
    };

    const lines: OcrLine[] = [];
    if (page?.blocks) {
      for (const block of page.blocks) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            if (line.words && line.words.length > 0) {
              lines.push({ words: line.words });
            }
          }
        }
      }
    }
    return lines;
  };

  const runOcr = useCallback(
    async (src: string, w: number, h: number) => {
      setIsScanning(true);
      setErrorMsg(null);
      setOcrProgress(0);
      setBreakResult(null);
      try {
        const worker = await getWorker();
        setOcrStatus("Pass 1/2: Reading text in browser...");
        const t0 = performance.now();
        const ocrInput1 = imgRef.current
          ? prepareCanvasForOcr(imgRef.current).canvas
          : src;
        const result1 = await worker.recognize(ocrInput1, {}, { blocks: true });
        const t1 = performance.now();
        const lines1 = extractLinesFromData(result1.data);
        const mapped1 = mapOcrLinesToDetections(lines1, w, h);

        let merged = mapped1.detections;
        let text2 = "";
        let pass2Ms = 0;

        if (imgRef.current) {
          setOcrStatus("Pass 2/2: High-contrast enlarged check...");
          const t2Start = performance.now();
          const ocrInput2 = prepareHighContrastCanvasForOcr(imgRef.current, 2);
          const result2 = await worker.recognize(
            ocrInput2,
            {},
            { blocks: true }
          );
          pass2Ms = Math.round(performance.now() - t2Start);
          const lines2 = scaleOcrLines(extractLinesFromData(result2.data), 2);
          const mapped2 = mapOcrLinesToDetections(lines2, w, h);
          merged = mergeMappedDetections(mapped1.detections, mapped2.detections);
          text2 = mapped2.fullText || result2.data.text || "";
        }

        const pass1Ms = Math.round(t1 - t0);
        setRawOcrText(
          `[Pass 1: ${pass1Ms}ms]\n${mapped1.fullText || result1.data.text || ""}` +
            (text2 ? `\n\n[Pass 2 (2x high-contrast): +${pass2Ms}ms]\n${text2}` : "")
        );
        setDetections(merged);
        setOcrStatus(
          merged.length > 0
            ? `Found ${merged.length} item${merged.length === 1 ? "" : "s"} (${pass1Ms}ms + ${pass2Ms}ms)`
            : `No matching patterns found (${pass1Ms}ms + ${pass2Ms}ms)`
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "OCR failed in browser"
        );
        setOcrStatus("OCR error");
      } finally {
        setIsScanning(false);
        setOcrProgress(100);
      }
    },
    [getWorker]
  );

  const loadImageSource = useCallback((url: string, name: string) => {
    if (activeUrlRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    if (exportedUrlRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(exportedUrlRef.current);
      exportedUrlRef.current = null;
    }
    activeUrlRef.current = url;
    setImageUrl(url);
    setImageName(name);
    setNaturalSize(null);
    setDetections([]);
    setManualBoxes([]);
    setRawOcrText("");
    setBreakResult(null);
    setErrorMsg(null);
    setOcrStatus("Preparing image...");
  }, []);

  const handleFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setErrorMsg("Please choose an image file (PNG, JPEG, WebP).");
        return;
      }
      const blobUrl = URL.createObjectURL(file);
      loadImageSource(blobUrl, file.name);
    },
    [loadImageSource]
  );

  const handleOpenSample = useCallback(
    (spec: SampleSpec) => {
      const dataUrl = renderSampleDataUrl(spec.id);
      loadImageSource(dataUrl, `sample-${spec.id}.png`);
    },
    [loadImageSource]
  );

  // Paste from clipboard anywhere on the desk
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFile]);

  const activeBoxes = useMemo<Rect[]>(() => {
    const fromDetections = detections
      .filter((d) => d.selected)
      .map((d) => d.rect);
    const fromManual = manualBoxes
      .filter((b) => b.selected)
      .map((b) => b.rect);
    return [...fromDetections, ...fromManual];
  }, [detections, manualBoxes]);

  const toggleDetection = (id: string) => {
    setDetections((prev) =>
      prev.map((d) => (d.id === id ? { ...d, selected: !d.selected } : d))
    );
  };

  const toggleManualBox = (id: string) => {
    setManualBoxes((prev) =>
      prev.map((b) => (b.id === id ? { ...b, selected: !b.selected } : b))
    );
  };

  const removeManualBox = (id: string) => {
    setManualBoxes((prev) => prev.filter((b) => b.id !== id));
  };

  const addKeyboardManualBox = () => {
    if (!naturalSize) return;
    const w = Math.round(naturalSize.w * 0.28);
    const h = Math.round(naturalSize.h * 0.08);
    const x = Math.round((naturalSize.w - w) / 2);
    const y = Math.round((naturalSize.h - h) / 2);
    setManualBoxes((prev) => [
      ...prev,
      {
        id: `man-${Date.now()}`,
        rect: { x, y, width: w, height: h },
        selected: true,
      },
    ]);
  };

  const nudgeManualBox = (
    id: string,
    dx: number,
    dy: number,
    dw = 0,
    dh = 0
  ) => {
    if (!naturalSize) return;
    setManualBoxes((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const width = Math.max(12, Math.min(naturalSize.w, b.rect.width + dw));
        const height = Math.max(
          12,
          Math.min(naturalSize.h, b.rect.height + dh)
        );
        const x = Math.max(
          0,
          Math.min(naturalSize.w - width, b.rect.x + dx)
        );
        const y = Math.max(
          0,
          Math.min(naturalSize.h - height, b.rect.y + dy)
        );
        return { ...b, rect: { x, y, width, height } };
      })
    );
  };

  // Pointer drawing on the document stage
  const toImageCoords = (clientX: number, clientY: number) => {
    if (!stageRef.current || !naturalSize) return null;
    const bounds = stageRef.current.getBoundingClientRect();
    const scaleX = naturalSize.w / bounds.width;
    const scaleY = naturalSize.h / bounds.height;
    const x = Math.max(
      0,
      Math.min(naturalSize.w, (clientX - bounds.left) * scaleX)
    );
    const y = Math.max(
      0,
      Math.min(naturalSize.h, (clientY - bounds.top) * scaleY)
    );
    return { x, y };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toImageCoords(e.clientX, e.clientY);
    if (!pt) return;
    drawStartRef.current = pt;
    setDraftRect({ x: pt.x, y: pt.y, width: 1, height: 1 });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !drawStartRef.current) return;
    const pt = toImageCoords(e.clientX, e.clientY);
    if (!pt) return;
    const start = drawStartRef.current;
    setDraftRect({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      width: Math.abs(pt.x - start.x),
      height: Math.abs(pt.y - start.y),
    });
  };

  const handleStagePointerUp = () => {
    if (!drawMode || !drawStartRef.current) return;
    drawStartRef.current = null;
    if (draftRect && draftRect.width >= 8 && draftRect.height >= 8) {
      setManualBoxes((prev) => [
        ...prev,
        {
          id: `man-${Date.now()}`,
          rect: {
            x: Math.round(draftRect.x),
            y: Math.round(draftRect.y),
            width: Math.round(draftRect.width),
            height: Math.round(draftRect.height),
          },
          selected: true,
        },
      ]);
    }
    setDraftRect(null);
  };

  const runExportAndBreakTest = async (boxesToApply: Rect[]) => {
    if (!imgRef.current || !naturalSize) return;
    setIsExporting(true);
    setErrorMsg(null);
    try {
      const { blob, imageData, width, height } = await exportFlattenedPng(
        imgRef.current,
        boxesToApply
      );

      // 1. Trigger download of flattened PNG
      if (exportedUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(exportedUrlRef.current);
      }
      const exportedUrl = URL.createObjectURL(blob);
      exportedUrlRef.current = exportedUrl;

      const baseName = imageName.replace(/\.[^.]+$/, "");
      const a = document.createElement("a");
      a.href = exportedUrl;
      a.download = `${baseName}-redacted.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // 2. "Try to break it": pixel check + re-run OCR + detectors on exported PNG
      const pixelCheck = verifyExportedPixels(
        imageData.data,
        width,
        height,
        boxesToApply
      );

      const worker = await getWorker();
      const recheck = await worker.recognize(exportedUrl, {}, { blocks: true });
      const lines = extractLinesFromData(recheck.data);
      const mapped = mapOcrLinesToDetections(lines, width, height);
      const recheckText = mapped.fullText || recheck.data.text || "";
      const ocrDetections = mapped.detections;
      const ocrWordCount = lines.reduce((acc, l) => acc + l.words.length, 0);

      setBreakResult({
        pixelCheck,
        ocrDetections,
        ocrWordCount,
        rawText: recheckText,
        exportedUrl,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Export or verification failed"
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAndBreakTest = () => runExportAndBreakTest(activeBoxes);

  const handleCoverRemaining = async () => {
    if (!breakResult || breakResult.ocrDetections.length === 0) return;
    const newBoxes: ManualBox[] = breakResult.ocrDetections.map((d, i) => ({
      id: `cover-${Date.now()}-${i}`,
      rect: d.rect,
      selected: true,
    }));
    const updatedManual = [...manualBoxes, ...newBoxes];
    setManualBoxes(updatedManual);
    const updatedActive = [
      ...detections.filter((d) => d.selected).map((d) => d.rect),
      ...updatedManual.filter((b) => b.selected).map((b) => b.rect),
    ];
    await runExportAndBreakTest(updatedActive);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f5] text-[#111111]">
      {/* Top Desk Bar */}
      <header className="border-b border-[#dcd8ce] bg-[#ffffff]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl font-bold tracking-tight">INKOUT</h1>
            <span className="text-xs font-mono uppercase tracking-wider text-[#555555]">
              Redaction Desk
            </span>
          </div>

          <p className="text-xs text-[#333333] border-l-2 border-[#c83e2b] pl-2.5">
            Your image is not uploaded. OCR and redaction run in your browser.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Choose image file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-sm font-medium border border-[#111111] bg-[#ffffff] hover:bg-[#111111] hover:text-[#ffffff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] transition-colors cursor-pointer"
            >
              Open image
            </button>
            <button
              type="button"
              disabled={!imageUrl || isScanning || isExporting}
              onClick={handleExportAndBreakTest}
              className="px-3 py-1.5 text-sm font-medium bg-[#111111] text-[#ffffff] disabled:opacity-40 hover:bg-[#2a2a2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c83e2b] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isExporting ? "Exporting & checking..." : "Export PNG"}
            </button>
            <span className="text-xs text-[#555555] max-w-[240px] leading-tight">
              OCR can miss text. Look over the image and draw a box on anything
              left.
            </span>
          </div>
        </div>
      </header>

      {/* Main Desk Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Document Sheet */}
        <section
          aria-label="Document workspace"
          className="lg:col-span-7 flex flex-col gap-3"
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border border-[#dcd8ce] bg-[#ffffff] px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={drawMode}
                disabled={!imageUrl}
                onClick={() => setDrawMode((v) => !v)}
                className={`px-2.5 py-1 text-xs font-mono border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] cursor-pointer disabled:opacity-40 ${
                  drawMode
                    ? "bg-[#111111] text-[#ffffff] border-[#111111]"
                    : "bg-[#ffffff] text-[#111111] border-[#111111]"
                }`}
              >
                {drawMode ? "Drawing box: ON" : "Draw box by hand"}
              </button>
              <button
                type="button"
                disabled={!imageUrl}
                onClick={addKeyboardManualBox}
                className="px-2.5 py-1 text-xs font-mono border border-[#dcd8ce] bg-[#faf9f5] hover:border-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] cursor-pointer disabled:opacity-40"
              >
                + Box (keyboard)
              </button>
            </div>
            <span className="text-xs font-mono text-[#555555]" aria-live="polite">
              {isScanning ? `${ocrStatus} ${ocrProgress}%` : ocrStatus}
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="border border-[#c83e2b] bg-[#ffffff] px-3 py-2 text-sm text-[#c83e2b] font-medium"
            >
              {errorMsg}
            </div>
          )}

          {/* Sheet / Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className={`border ${
              isDraggingFile
                ? "border-[#c83e2b] bg-[#fffaf8]"
                : "border-[#111111] bg-[#ffffff]"
            } p-3`}
          >
            {!imageUrl ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-4">
                <div className="w-16 h-3 bg-[#111111] ink-bar-roll" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-base font-semibold">
                    Drop or paste an image here
                  </p>
                  <p className="text-sm text-[#555555]">
                    Press <kbd className="font-mono border border-[#dcd8ce] px-1">Ctrl+V</kbd>{" "}
                    to paste a screenshot, or open a fictional sample below.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {SAMPLE_SPECS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleOpenSample(s)}
                      className="px-2.5 py-1.5 text-xs font-mono border border-[#111111] bg-[#faf9f5] hover:bg-[#111111] hover:text-[#ffffff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] cursor-pointer"
                    >
                      Sample: {s.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div
                  ref={stageRef}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  className={`relative w-full select-none overflow-hidden border border-[#dcd8ce] ${
                    drawMode ? "cursor-crosshair touch-none" : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    src={imageUrl}
                    alt={`Document being redacted: ${imageName}`}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      const w = img.naturalWidth;
                      const h = img.naturalHeight;
                      setNaturalSize({ w, h });
                      runOcr(imageUrl, w, h);
                    }}
                    className="block w-full h-auto"
                    draggable={false}
                  />

                  {naturalSize &&
                    detections.map((det) => {
                      const left = `${(det.rect.x / naturalSize.w) * 100}%`;
                      const top = `${(det.rect.y / naturalSize.h) * 100}%`;
                      const width = `${(det.rect.width / naturalSize.w) * 100}%`;
                      const height = `${(det.rect.height / naturalSize.h) * 100}%`;
                      return (
                        <button
                          key={det.id}
                          type="button"
                          onClick={() => {
                            if (!drawMode) toggleDetection(det.id);
                          }}
                          aria-label={`${det.selected ? "Keep redacted" : "Restore"} ${det.label}: ${det.value}`}
                          style={{ left, top, width, height }}
                          className={`absolute focus-visible:outline-2 focus-visible:outline-[#c83e2b] ${
                            det.selected
                              ? "bg-[#111111] ring-1 ring-[#faf9f5]/55 ink-bar-roll"
                              : "border-2 border-dashed border-[#c83e2b] bg-transparent"
                          } ${drawMode ? "pointer-events-none" : "cursor-pointer"}`}
                        />
                      );
                    })}

                  {naturalSize &&
                    manualBoxes.map((box) => {
                      const left = `${(box.rect.x / naturalSize.w) * 100}%`;
                      const top = `${(box.rect.y / naturalSize.h) * 100}%`;
                      const width = `${(box.rect.width / naturalSize.w) * 100}%`;
                      const height = `${(box.rect.height / naturalSize.h) * 100}%`;
                      return (
                        <div
                          key={box.id}
                          style={{ left, top, width, height }}
                          className={`absolute pointer-events-none ${
                            box.selected
                              ? "bg-[#111111] ring-1 ring-[#faf9f5]/55 ink-bar-roll"
                              : "border-2 border-dashed border-[#555555]"
                          }`}
                        />
                      );
                    })}

                  {naturalSize && draftRect && (
                    <div
                      style={{
                        left: `${(draftRect.x / naturalSize.w) * 100}%`,
                        top: `${(draftRect.y / naturalSize.h) * 100}%`,
                        width: `${(draftRect.width / naturalSize.w) * 100}%`,
                        height: `${(draftRect.height / naturalSize.h) * 100}%`,
                      }}
                      className="absolute border-2 border-[#c83e2b] bg-[#111111]/40 pointer-events-none"
                    />
                  )}
                </div>

                {/* Quick sample switcher when an image is already loaded */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#555555]">
                  <span className="font-mono truncate">{imageName}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLE_SPECS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleOpenSample(s)}
                        className="px-2 py-0.5 font-mono border border-[#dcd8ce] hover:border-[#111111] text-[#111111] cursor-pointer"
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Findings + Try to break it */}
        <aside
          aria-label="Detections and verification"
          className="lg:col-span-5 flex flex-col gap-4"
        >
          {/* Findings Panel */}
          <div className="border border-[#111111] bg-[#ffffff] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#dcd8ce] pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider">
                Found details ({detections.length + manualBoxes.length})
              </h2>
              {detections.length > 0 && (
                <div className="flex gap-2 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() =>
                      setDetections((p) => p.map((d) => ({ ...d, selected: true })))
                    }
                    className="underline cursor-pointer"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDetections((p) => p.map((d) => ({ ...d, selected: false })))
                    }
                    className="underline cursor-pointer"
                  >
                    None
                  </button>
                </div>
              )}
            </div>

            {detections.length === 0 && manualBoxes.length === 0 ? (
              <p className="text-xs text-[#555555]">
                {imageUrl
                  ? isScanning
                    ? "Scanning image for Aadhaar, PAN, phone, email, and UPI..."
                    : "No patterns matched. Use Draw box by hand or + Box (keyboard) to hide anything else."
                  : "Load an image or open a sample to scan."}
              </p>
            ) : (
              <ul className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-1">
                {detections.map((det) => {
                  const isWarning = det.kind === "possible_aadhaar";
                  return (
                    <li
                      key={det.id}
                      className="border border-[#dcd8ce] p-2.5 flex items-start justify-between gap-2 bg-[#faf9f5]"
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={det.selected}
                          onChange={() => toggleDetection(det.id)}
                          className="mt-1 h-4 w-4 accent-[#111111] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs font-semibold uppercase tracking-wide ${
                                isWarning ? "text-[#c83e2b]" : "text-[#111111]"
                              }`}
                            >
                              {det.label}
                            </span>
                          </div>
                          <div className="font-mono text-sm break-all text-[#111111]">
                            {det.value}
                          </div>
                          {det.reason && (
                            <div className="text-xs text-[#555555] mt-0.5">
                              {det.reason}
                            </div>
                          )}
                        </div>
                      </label>
                    </li>
                  );
                })}

                {manualBoxes.map((box, idx) => (
                  <li
                    key={box.id}
                    className="border border-[#dcd8ce] p-2.5 flex flex-col gap-2 bg-[#faf9f5]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={box.selected}
                          onChange={() => toggleManualBox(box.id)}
                          className="h-4 w-4 accent-[#111111]"
                        />
                        <span className="text-xs font-semibold uppercase">
                          Manual box #{idx + 1}
                        </span>
                        <span className="text-xs font-mono text-[#555555]">
                          {box.rect.width}×{box.rect.height}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeManualBox(box.id)}
                        className="text-xs font-mono text-[#c83e2b] underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1 text-xs font-mono">
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, -16, 0)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                        aria-label={`Move manual box ${idx + 1} left`}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 16, 0)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                        aria-label={`Move manual box ${idx + 1} right`}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, -16)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                        aria-label={`Move manual box ${idx + 1} up`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, 16)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                        aria-label={`Move manual box ${idx + 1} down`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, 0, 20, 0)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                      >
                        +W
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, 0, -20, 0)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                      >
                        -W
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, 0, 0, 16)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                      >
                        +H
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeManualBox(box.id, 0, 0, 0, -16)}
                        className="px-1.5 py-0.5 border border-[#dcd8ce] bg-[#ffffff] cursor-pointer"
                      >
                        -H
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {rawOcrText && (
              <details className="border-t border-[#dcd8ce] pt-2 text-xs">
                <summary className="cursor-pointer font-mono text-[#555555]">
                  Raw OCR text
                </summary>
                <pre className="mt-2 p-2 bg-[#faf9f5] border border-[#dcd8ce] font-mono text-[11px] whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {rawOcrText}
                </pre>
              </details>
            )}
          </div>

          {/* Try to break it Panel */}
          <div className="border border-[#111111] bg-[#ffffff] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#dcd8ce] pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider">
                Try to break it
              </h2>
              <button
                type="button"
                disabled={!imageUrl || isExporting || isScanning}
                onClick={handleExportAndBreakTest}
                className="text-xs font-mono underline disabled:opacity-40 cursor-pointer"
              >
                {breakResult ? "Re-run check" : "Export & run check"}
              </button>
            </div>

            {!breakResult ? (
              <p className="text-xs text-[#555555]">
                Click <strong>Export PNG</strong> to save a flattened PNG (solid
                black pixels, no layers, no metadata). Inkout will then verify
                every pixel in your selected boxes and re-run OCR + detectors on
                the exported file.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5 text-xs">
                {/* 1. Pixel check */}
                <div className="border border-[#dcd8ce] p-2.5 bg-[#faf9f5]">
                  <div className="font-semibold uppercase tracking-wide mb-1">
                    1. Pixel check (exported PNG)
                  </div>
                  {breakResult.pixelCheck.checkedBoxes === 0 ? (
                    <p className="text-[#c83e2b] font-medium">
                      0 redaction boxes were selected. Nothing was covered.
                    </p>
                  ) : breakResult.pixelCheck.allBoxesSolidBlack ? (
                    <p className="font-mono">
                      Checked {breakResult.pixelCheck.checkedBoxes} box(es) (
                      {breakResult.pixelCheck.checkedPixels.toLocaleString()}{" "}
                      pixels): 100% solid black (0 non-black pixels).
                    </p>
                  ) : (
                    <p className="font-mono text-[#c83e2b] font-semibold">
                      Warning: {breakResult.pixelCheck.nonBlackPixels} non-black
                      pixels found inside selected boxes!
                    </p>
                  )}
                </div>

                {/* 2. OCR re-scan */}
                <div className="border border-[#dcd8ce] p-2.5 bg-[#faf9f5]">
                  <div className="font-semibold uppercase tracking-wide mb-1">
                    2. OCR + detector re-scan (exported PNG)
                  </div>
                  {breakResult.ocrDetections.length === 0 ? (
                    <p className="font-mono">
                      0 Aadhaar, PAN, phone, email, or UPI matches detected in
                      exported PNG ({breakResult.ocrWordCount} OCR words read).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[#c83e2b] font-semibold">
                        Still readable in exported PNG (
                        {breakResult.ocrDetections.length}):
                      </p>
                      <ul className="space-y-1">
                        {breakResult.ocrDetections.map((d) => (
                          <li key={d.id} className="font-mono text-[#c83e2b]">
                            {d.label}: {d.value}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={handleCoverRemaining}
                        className="px-2.5 py-1 text-xs font-mono font-semibold bg-[#c83e2b] text-[#ffffff] hover:bg-[#a83222] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] cursor-pointer disabled:opacity-40"
                      >
                        Cover these
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-[#c83e2b] border-l-2 border-[#c83e2b] pl-2">
                  Checked: solid-black pixels in selected boxes + Tesseract.js
                  OCR re-scan + pattern detectors. OCR can miss small, tilted,
                  blurry, or handwritten text—always inspect the exported PNG
                  yourself before sharing.
                </p>
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
