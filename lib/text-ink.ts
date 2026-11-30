import { bounds, recognize } from "./handwriting";
import { classifyGlyph } from "./ink-classifier";
import { penAscii, penSymbol, type OcrResult } from "./math-ink";
import { toLatex } from "./notebook-math";
import type { Ink } from "./types";

const printable = (s: string) => /^[\x20-\x7e]+$/.test(s);
const raw = (text = ""): OcrResult => ({ text, confident: false });
function mathText(s: string) {
  return s === "\\sqrt" ? "\\sqrt{}" : toLatex(s);
}
export async function readGlyph(
  strokes: Ink[],
  w: number,
  h: number,
  math: boolean,
): Promise<OcrResult> {
  const vector = penAscii(strokes, w, h);
  const geometric = penSymbol(strokes, w, h, math);
  const ops = penSymbol(strokes, w, h, true);
  const ranks = await classifyGlyph(strokes, w, h);
  const [best, second] = ranks;
  if (
    (best?.text === "~other~" && best.score > 0.53) ||
    (!math && best && !printable(best.text) && best.score > 0.87)
  )
    return { text: "", confident: false, keepInk: true };
  const accepted = (s: string) => (math ? mathText(s) : s);
  const strong = (s: string) => ({ text: accepted(s), confident: true });
  // Use a different evidence source for ambiguous outlines. Both modes must
  // consider non-ASCII classes before accepting an ASCII replacement.
  if (geometric && (math || printable(geometric))) {
    if (
      !best ||
      best.score < 0.78 ||
      accepted(best.text) === geometric ||
      ["+", "=", "-", "\\sqrt{}", "\\int", "\\sum", "\\infty"].includes(
        geometric,
      )
    )
      return strong(geometric);
  }
  if (
    vector &&
    (!best ||
      best.score < 0.8 ||
      best.text.toLowerCase() === vector.toLowerCase())
  )
    return strong(vector);
  if (
    !math &&
    ["+", "-", "=", "<", ">", "/"].includes(ops) &&
    (!best || best.score < 0.87 || best.text === ops)
  )
    return strong(ops);
  if (!best || best.text === "~other~" || (!math && !printable(best.text)))
    return raw();
  if (
    best.score >= (math ? 0.86 : 0.9) &&
    best.score - (second?.score ?? 0) > 0.32
  )
    return strong(best.text);
  return raw(accepted(best.text));
}
export async function readText(
  strokes: Ink[],
  w: number,
  h: number,
  lang: string,
): Promise<OcrResult> {
  const b = bounds(strokes),
    height = ((b.bottom - b.top) * h) / 1000,
    width = ((b.right - b.left) * w) / 1000;
  if (
    height > 185 ||
    width > w * 0.98 ||
    strokes.length > 100 ||
    Math.max(height, width) < 5
  )
    return raw();
  const sorted = strokes
    .map((stroke) => ({ stroke, ...bounds([stroke]) }))
    .sort((a, b) => a.left - b.left);
  const groups: { left: number; right: number; strokes: Ink[] }[] = [];
  for (const item of sorted) {
    const last = groups.at(-1);
    if (last && item.left <= last.right + (1.5 * 1000) / w) {
      last.strokes.push(item.stroke);
      last.right = Math.max(last.right, item.right);
    } else
      groups.push({
        left: item.left,
        right: item.right,
        strokes: [item.stroke],
      });
  }
  if (groups.length === 1 && width < Math.max(26, height * 1.5)) {
    const glyph = await readGlyph(strokes, w, h, false);
    if (glyph.confident || glyph.keepInk) return glyph;
    const result = await recognize(strokes, w, h, lang);
    if (
      result.confident &&
      printable(result.text) &&
      (result.text.length > 1 || !glyph.text || glyph.text === result.text)
    )
      return result;
    return raw(result.text || glyph.text);
  }
  const whole = await recognize(strokes, w, h, lang).catch(() => raw());
  if (
    whole.confident &&
    printable(whole.text) &&
    whole.text.replace(/\s/g, "").length >= Math.max(2, groups.length * 0.55)
  )
    return whole;
  if (whole.text && !printable(whole.text)) return raw();
  if (groups.length < 2 || groups.length > 35) return raw(whole.text);
  const parts = await Promise.all(
    groups.map((g) => readGlyph(g.strokes, w, h, false)),
  );
  if (parts.some((p) => p.keepInk)) return raw();
  if (parts.every((p) => p.confident && p.text.length === 1)) {
    const joined = parts
      .map(
        (p, i) =>
          (i &&
          ((groups[i].left - groups[i - 1].right) * w) / 1000 >
            Math.max(10, height * 0.52)
            ? " "
            : "") + p.text,
      )
      .join("");
    return { text: joined, confident: true };
  }
  return raw(
    whole.text ||
      (parts.every((p) => p.text) ? parts.map((p) => p.text).join("") : ""),
  );
}
