import { script } from "./client-api";
import type { Ink, Point } from "./types";
type Stroke = { addPoint(p: { x: number; y: number; t: number }): void };
type Recognizer = {
  startDrawing(h: Record<string, unknown>): {
    addStroke(s: Stroke): void;
    getPrediction(): Promise<{ text: string }[]>;
  };
  finish(): void;
};
type Ocr = {
  setParameters(o: Record<string, string>): Promise<void>;
  recognize(
    x: HTMLCanvasElement,
  ): Promise<{ data: { text: string; confidence: number } }>;
};
declare global {
  interface Window {
    HandwritingStroke?: new () => Stroke;
    Tesseract?: {
      createWorker(
        l: string[],
        o: number,
        opts: Record<string, unknown>,
      ): Promise<Ocr>;
    };
  }
}
let engine: Promise<Ocr> | undefined;
let queue: Promise<unknown> = Promise.resolve();
let pageSeg = "7";
async function localEngine() {
  if (!engine)
    engine = (async () => {
      await script("/vendor/ocr/tesseract.min.js");
      const base = new URL("/vendor/ocr/", location.href).href;
      const w = await window.Tesseract!.createWorker(["eng", "vie"], 1, {
        workerPath: base + "worker.min.js",
        workerBlobURL: false,
        corePath: base + "tesseract-core-lstm.js",
        langPath: base,
        errorHandler: () => {},
      });
      await w.setParameters({
        tessedit_pageseg_mode: "7",
        user_defined_dpi: "220",
        preserve_interword_spaces: "1",
      });
      return w;
    })().catch((e) => {
      engine = undefined;
      throw e;
    });
  return engine;
}
export function bounds(strokes: Ink[]) {
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  for (const s of strokes)
    for (const [x, y] of s.points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  return { left, top, right, bottom };
}
async function native(strokes: Ink[], w: number, h: number, language: string) {
  const nav = navigator as Navigator & {
      createHandwritingRecognizer?: (o: {
        languages: string[];
      }) => Promise<Recognizer>;
    },
    C = window.HandwritingStroke;
  if (!C || !nav.createHandwritingRecognizer) return "";
  let r: Recognizer | undefined;
  try {
    r = await nav.createHandwritingRecognizer({ languages: [language] });
    const d = r.startDrawing({
      recognitionType: "text",
      inputType: "pen",
      alternatives: 1,
    });
    let t = 0;
    for (const s of strokes) {
      const stroke = new C();
      for (const [x, y] of s.points)
        stroke.addPoint({ x: (x * w) / 1000, y: (y * h) / 1000, t: (t += 10) });
      d.addStroke(stroke);
      t += 100;
    }
    return (await d.getPrediction())[0]?.text.trim() || "";
  } catch {
    return "";
  } finally {
    r?.finish();
  }
}
export async function recognize(
  strokes: Ink[],
  w: number,
  h: number,
  language: string,
) {
  const exact =
    (await native(strokes, w, h, language)) ||
    (language === "vi" ? await native(strokes, w, h, "en") : "");
  if (exact) return { text: exact, confident: exact.length > 1 };
  const b = bounds(strokes),
    width = Math.max(2, ((b.right - b.left) * w) / 1000),
    height = Math.max(2, ((b.bottom - b.top) * h) / 1000),
    k = Math.min(4, 100 / height, 1600 / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * k) + 36;
  canvas.height = Math.ceil(height * k) + 36;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ctx.strokeStyle = "#171717";
  ctx.lineWidth = Math.max(2, 2.8 * k);
  ctx.lineCap = ctx.lineJoin = "round";
  const cv = ([x, y]: Point): [number, number] => [
    ((x - b.left) * w * k) / 1000 + 18,
    ((y - b.top) * h * k) / 1000 + 18,
  ];
  for (const s of strokes) {
    ctx.beginPath();
    if (s.points.length === 1) {
      const [x, y] = cv(s.points[0]);
      ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(...cv(s.points[0]));
      for (const p of s.points.slice(1)) ctx.lineTo(...cv(p));
      ctx.stroke();
    }
  }
  const job = queue.then(async () => {
    const worker = await localEngine();
    const mode =
      width / height < 1.12 && strokes.length <= 4
        ? "10"
        : width / height > 6.5
          ? "7"
          : "8";
    if (pageSeg !== mode) {
      await worker.setParameters({ tessedit_pageseg_mode: mode });
      pageSeg = mode;
    }
    const first = await worker.recognize(canvas);
    if (mode === "10" || first.data.confidence >= 82) return first;
    const alternate = mode === "7" ? "13" : "7";
    await worker.setParameters({ tessedit_pageseg_mode: alternate });
    pageSeg = alternate;
    const second = await worker.recognize(canvas);
    return first.data.confidence >= second.data.confidence ? first : second;
  });
  queue = job.catch(() => {});
  const result = await job,
    text = result.data.text.replace(/\s+/g, " ").trim().slice(0, 1500);
  return {
    text,
    confident:
      !!text && result.data.confidence >= (text.length === 1 ? 87 : 83),
  };
}
