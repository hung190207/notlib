import type { Ink } from "./types";
import { toLatex } from "./notebook-math";
type XY = [number, number];
type Shape = { paths: XY[][]; aspect: number };
type Pattern = { source: string; distinctive: boolean; shape: Shape };
const distance = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function sample(line: XY[], count = 24): XY[] {
  const lens = [0];
  for (let i = 1; i < line.length; i++)
    lens.push(lens[i - 1] + distance(line[i - 1], line[i]));
  const length = lens.at(-1)!;
  if (!length) return Array.from({ length: count }, () => line[0]);
  let j = 1;
  return Array.from({ length: count }, (_, i) => {
    const at = (length * i) / (count - 1);
    while (j < line.length - 1 && lens[j] < at) j++;
    const a = line[j - 1],
      b = line[j],
      t = (at - lens[j - 1]) / (lens[j] - lens[j - 1] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as XY;
  });
}
function shape(lines: XY[][]): Shape {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const line of lines)
    for (const [x, y] of line) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const w = x1 - x0,
    h = y1 - y0,
    k = Math.max(w, h, 0.001);
  return {
    aspect: (w + 0.045 * k) / (h + 0.045 * k),
    paths: lines.map((line) =>
      sample(line).map(([x, y]) => [
        (x - x0 - w / 2) / k,
        (y - y0 - h / 2) / k,
      ]),
    ),
  };
}
function pattern(
  source: string,
  distinctive: boolean,
  ...paths: string[]
): Pattern {
  return {
    source,
    distinctive,
    shape: shape(
      paths.map((path) =>
        path.split(" ").map((pt) => pt.split(",").map(Number) as XY),
      ),
    ),
  };
}
const patterns: Pattern[] = [
  pattern("\\sqrt{}", true, "0,55 13,46 27,83 44,13 95,13"),
  pattern("\\sqrt{}", true, "0,52 10,46 23,80 40,10 97,10"),
  pattern(
    "\\int",
    true,
    "74,6 66,0 56,4 51,15 47,36 43,63 39,84 32,95 22,96 17,90",
  ),
  pattern("\\int", true, "69,3 60,0 52,4 48,18 45,45 42,71 38,90 31,99 22,98"),
  pattern("\\sum", true, "93,10 18,10 51,48 15,90 94,90"),
  pattern("\\sum", true, "94,19 89,9 15,9 50,48 15,90 89,90 94,79"),
  pattern(
    "\\infty",
    true,
    "50,49 33,35 17,28 7,34 4,47 9,59 20,66 32,62 51,48 67,35 80,29 92,34 96,46 93,58 80,66 66,61 50,49",
  ),
  pattern(
    "\\infty",
    true,
    "10,48 14,37 25,32 37,37 62,58 75,64 89,58 94,47 90,35 78,30 65,36 38,58 24,65 14,59 10,48",
  ),
  pattern(
    "\\pi",
    true,
    "8,27 25,22 90,22",
    "34,24 32,54 23,83",
    "67,23 62,66 66,80 77,78",
  ),
  pattern("\\pi", true, "8,27 25,22 90,22", "34,24 32,54 23,83", "69,23 66,82"),
  pattern(
    "\\pi",
    true,
    "12,24 85,24",
    "33,23 29,57 23,82 31,35 35,24 66,24 63,66 67,81 78,78",
  ),
  pattern("\\neq", true, "13,38 86,38", "13,65 86,65", "69,13 30,89"),
  pattern("\\leq", true, "80,17 23,45 80,70", "22,81 82,81"),
  pattern("\\geq", true, "20,17 77,45 20,70", "18,81 78,81"),
  pattern("\\pm", true, "18,39 82,39", "50,12 50,66", "18,83 82,83"),
  pattern("\\div", true, "14,47 88,47", "50,19", "50,75"),
  pattern(
    "\\approx",
    true,
    "9,38 23,29 35,29 56,39 72,41 88,32",
    "9,64 23,55 35,55 56,65 72,67 88,58",
  ),
  pattern("\\to", true, "6,50 93,50", "68,25 93,50 67,74"),
  pattern("\\to", true, "6,50 93,50 70,29 93,50 70,70"),
  pattern("\\leftarrow", true, "7,50 94,50", "32,25 7,50 33,75"),
  pattern("\\Delta", false, "50,7 10,87 91,87 50,7"),
  pattern(
    "\\theta",
    false,
    "47,11 64,13 72,28 70,52 59,78 45,88 32,86 25,71 28,47 36,24 47,11",
    "29,50 68,50",
  ),
  pattern("\\lambda", false, "23,11 34,16 44,35 63,70 77,86", "44,36 20,86"),
  pattern("\\times", false, "17,18 83,82", "17,82 83,18"),
  pattern("+", false, "12,50 89,50", "51,11 51,89"),
  pattern("=", false, "10,34 90,34", "10,62 90,62"),
  pattern("-", false, "8,50 93,50"),
  pattern("<", false, "83,18 20,50 82,81"),
  pattern(">", false, "20,18 82,51 20,82"),
  pattern("/", false, "18,86 82,14"),
];
function lineDistance(a: XY[], b: XY[]) {
  let forward = 0,
    backward = 0;
  for (let i = 0; i < a.length; i++) {
    forward += distance(a[i], b[i]);
    backward += distance(a[i], b[b.length - 1 - i]);
  }
  return Math.min(forward, backward) / a.length;
}
function match(a: Shape, b: Shape) {
  if (a.paths.length !== b.paths.length) return Infinity;
  // At most three strokes per template: check each assignment, including reversed stroke direction.
  const paths = a.paths;
  function visit(i: number, used: number): number {
    if (i === paths.length) return 0;
    let best = Infinity;
    for (let j = 0; j < paths.length; j++)
      if (!(used & (1 << j)))
        best = Math.min(
          best,
          lineDistance(paths[i], b.paths[j]) + visit(i + 1, used | (1 << j)),
        );
    return best;
  }
  return (
    visit(0, 0) / paths.length +
    Math.min(2, Math.abs(Math.log(a.aspect / b.aspect))) * 0.057
  );
}
export function penSymbol(
  strokes: Ink[],
  w: number,
  h: number,
  mathTool: boolean,
) {
  if (!strokes.length || strokes.length > 3) return "";
  const lines = strokes.map((s) =>
    s.points.map(([x, y]) => [(x * w) / 1000, (y * h) / 1000] as XY),
  );
  if (!lines.some((l) => l.some((p) => distance(p, l[0]) >= 7))) return "";
  const actual = shape(lines),
    scores = new Map<string, number>();
  for (const p of patterns) {
    if (!mathTool && !p.distinctive) continue;
    const score = match(actual, p.shape);
    if (score < (scores.get(p.source) ?? Infinity)) scores.set(p.source, score);
  }
  const best = [...scores].sort((a, b) => a[1] - b[1]);
  if (!best.length) return "";
  const [source, score] = best[0],
    margin = (best[1]?.[1] ?? 1) - score;
  return score < (mathTool ? 0.112 : 0.083) && (score < 0.038 || margin > 0.016)
    ? source
    : "";
}
type Bounds = { l: number; r: number; t: number; b: number };
function box(stroke: Ink): Bounds {
  let l = 1000,
    r = 0,
    t = 1000,
    b = 0;
  for (const [x, y] of stroke.points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return { l, r, t, b };
}
export type OcrResult = { text: string; confident: boolean };
export async function penEquation(
  strokes: Ink[],
  w: number,
  h: number,
  ocr: (s: Ink[]) => Promise<OcrResult>,
  depth = 0,
): Promise<string> {
  const whole = penSymbol(strokes, w, h, true);
  if (whole) return whole;
  if (!strokes.length || strokes.length > 72) return "";
  const boxes = strokes
    .map((s) => ({ stroke: s, ...box(s) }))
    .sort((a, b) => a.l - b.l);
  if (depth < 3 && boxes.length > 1) {
    for (const radical of boxes) {
      if (penSymbol([radical.stroke], w, h, true) !== "\\sqrt{}") continue;
      const span = radical.r - radical.l,
        other = boxes.filter((item) => item !== radical);
      const inside = other.every(
        (item) =>
          (item.l + item.r) / 2 > radical.l + 0.32 * span &&
          item.l >= radical.l + 0.16 * span &&
          item.r <= radical.r + 0.13 * span &&
          item.t >= radical.t - (2 * 1000) / h &&
          item.b <= radical.b + (radical.b - radical.t) * 0.45,
      );
      if (inside) {
        const content = await penEquation(
          other.map((item) => item.stroke),
          w,
          h,
          ocr,
          depth + 1,
        );
        if (content) return "\\sqrt{" + content + "}";
      }
    }
    const bars = boxes
      .filter(
        (b) =>
          ((b.r - b.l) * w) / 1000 >= 16 &&
          (b.r - b.l) * w > 5 * Math.max((b.b - b.t) * h, 1),
      )
      .sort((a, b) => b.r - b.l - (a.r - a.l));
    for (const bar of bars) {
      if (penSymbol([bar.stroke], w, h, true) !== "-") continue;
      const span = bar.r - bar.l,
        middle = (bar.t + bar.b) / 2,
        padding = (2 * 1000) / h;
      const other = boxes.filter((x) => x !== bar);
      if (
        !other.every(
          (x) => x.l >= bar.l - 0.16 * span && x.r <= bar.r + 0.16 * span,
        )
      )
        continue;
      const above = other.filter(
        (x) => x.b < middle + padding && (x.t + x.b) / 2 < middle - padding,
      );
      const below = other.filter(
        (x) => x.t > middle - padding && (x.t + x.b) / 2 > middle + padding,
      );
      if (
        !above.length ||
        !below.length ||
        above.length + below.length !== other.length
      )
        continue;
      const numerator = await penEquation(
        above.map((x) => x.stroke),
        w,
        h,
        ocr,
        depth + 1,
      );
      const denominator = await penEquation(
        below.map((x) => x.stroke),
        w,
        h,
        ocr,
        depth + 1,
      );
      if (numerator && denominator)
        return "\\frac{" + numerator + "}{" + denominator + "}";
    }
  }
  const groups: { r: number; t: number; b: number; items: Ink[] }[] = [];
  for (const item of boxes) {
    const prev = groups.at(-1);
    if (prev && item.l <= prev.r + (3 * 1000) / w) {
      prev.r = Math.max(prev.r, item.r);
      prev.t = Math.min(prev.t, item.t);
      prev.b = Math.max(prev.b, item.b);
      prev.items.push(item.stroke);
    } else
      groups.push({ r: item.r, t: item.t, b: item.b, items: [item.stroke] });
  }
  if (groups.length > 16) return "";
  const heights = groups.map((g) => g.b - g.t).sort((a, b) => a - b);
  const typical = heights[Math.ceil(0.65 * (heights.length - 1))];
  const baselines = groups
    .filter((g) => g.b - g.t >= typical * 0.82)
    .map((g) => g.t)
    .sort((a, b) => a - b);
  const top = baselines[Math.floor(baselines.length / 2)];
  const tokens: string[] = [];
  for (const group of groups) {
    let token = penSymbol(group.items, w, h, true);
    if (!token) {
      const vector = penAscii(group.items, w, h);
      const read = vector
        ? { text: vector, confident: true }
        : await ocr(group.items);
      if (
        !read.confident ||
        !read.text ||
        ![...read.text].every(
          (c) => /[0-9A-Za-z+*/=().,<>^_ \-]/.test(c) || toLatex(c) !== c,
        )
      )
        return "";
      token = toLatex(read.text);
    }
    const height = group.b - group.t;
    if (
      tokens.length &&
      typical > 0 &&
      height < typical * 0.81 &&
      group.b < top + typical * 0.6
    )
      token = "^{" + token + "}";
    else if (
      tokens.length &&
      typical > 0 &&
      height < typical * 0.81 &&
      group.t > top + typical * 0.62
    )
      token = "_{" + token + "}";
    tokens.push(token);
  }
  return tokens.join(" ");
}

// Extra exemplars rescue clear single-stroke glyphs that line OCR commonly misses.
// Nearly indistinguishable shapes such as O/0 and l/1 rely on OCR context.
const asciiTemplates = [
  pattern("A", false, "13,88 45,12 51,8 86,88", "27,63 71,63"),
  pattern(
    "B",
    false,
    "25,91 25,12",
    "25,14 56,12 73,20 74,34 65,43 28,49 56,48 76,57 78,72 71,84 53,89 25,87",
  ),
  pattern(
    "C",
    false,
    "82,22 69,13 49,12 31,20 20,39 19,61 29,79 46,87 65,86 82,74",
  ),
  pattern(
    "D",
    false,
    "24,13 24,87",
    "24,13 49,13 67,22 80,39 80,60 66,78 48,87 24,87",
  ),
  pattern("E", false, "80,13 22,13 22,88 82,88", "22,49 68,49"),
  pattern("F", false, "80,13 22,13 22,88", "22,48 67,48"),
  pattern("H", false, "21,12 21,88", "79,12 79,88", "21,50 79,50"),
  pattern("K", false, "23,11 23,90", "79,12 25,52 81,88"),
  pattern("L", false, "22,12 22,88 81,88"),
  pattern("M", false, "12,89 12,12 48,61 86,12 86,89"),
  pattern("N", false, "18,89 18,11 80,88 80,11"),
  pattern("P", false, "25,89 25,12 55,12 72,19 76,33 68,48 53,54 25,53"),
  pattern(
    "R",
    false,
    "25,89 25,12 55,12 72,19 76,33 68,48 53,54 25,53",
    "46,53 82,89",
  ),
  pattern("T", false, "11,15 87,15", "50,15 50,90"),
  pattern("U", false, "20,12 20,66 27,82 43,89 59,88 74,79 79,65 79,12"),
  pattern("W", false, "8,12 24,87 50,38 74,87 94,12"),
  pattern("Y", false, "13,12 50,51 86,12", "50,51 50,88"),
  pattern("Z", false, "15,13 85,13 15,87 85,87"),
  pattern("2", false, "20,28 32,15 50,11 67,15 75,28 72,42 57,58 24,86 80,86"),
  pattern(
    "3",
    false,
    "20,25 37,15 57,15 72,24 71,37 59,47 41,51 61,52 75,62 75,73 64,86 44,90 24,83",
  ),
  pattern("4", false, "66,10 15,63 83,63", "65,11 65,91"),
  pattern(
    "5",
    false,
    "78,14 29,14 24,48 40,42 60,43 76,56 77,73 66,86 45,89 24,82",
  ),
  pattern(
    "6",
    false,
    "68,10 47,22 32,39 22,61 25,79 38,89 55,89 70,80 75,65 67,52 52,46 35,49 23,61",
  ),
  pattern("7", false, "14,15 85,15 43,89"),
  pattern(
    "9",
    false,
    "72,45 61,54 42,58 26,50 20,35 26,19 41,11 57,12 71,22 74,38 65,63 50,88",
  ),
  pattern("!", false, "49,12 49,64", "49,86"),
  pattern(
    "?",
    false,
    "18,29 29,15 48,11 67,16 75,28 72,41 56,52 48,60 48,70",
    "48,86",
  ),
  pattern(
    "#",
    false,
    "38,12 27,87",
    "70,12 59,87",
    "17,38 85,38",
    "13,63 80,63",
  ),
  pattern(
    "%",
    false,
    "22,86 78,12",
    "32,15 42,19 44,31 37,39 26,38 20,29 23,20 32,15",
    "71,61 81,65 83,77 76,85 65,84 59,75 62,66 71,61",
  ),
  pattern(
    "&",
    false,
    "81,86 60,69 37,44 31,27 37,16 49,13 58,19 59,29 52,41 32,53 21,65 20,77 29,87 46,89 62,81 84,52",
  ),
  pattern(
    "@",
    false,
    "65,42 57,34 45,34 36,42 32,54 36,62 47,62 60,48 66,34 61,59 66,66 77,62 86,51 87,34 80,20 63,12 40,12 21,23 12,39 10,60 18,74 33,85 51,89 72,84",
  ),
  pattern("*", false, "50,13 50,86", "15,28 84,72", "15,72 84,28"),
  pattern("[", false, "66,13 34,13 34,86 66,86"),
  pattern("]", false, "33,13 66,13 66,86 33,86"),
  pattern(":", false, "50,27", "50,72"),
];
export function penAscii(strokes: Ink[], w: number, h: number) {
  if (!strokes.length || strokes.length > 4) return "";
  const lines = strokes.map((s) =>
    s.points.map(([x, y]) => [(x * w) / 1000, (y * h) / 1000] as XY),
  );
  let extent = 0;
  for (const line of lines)
    for (const point of line)
      extent = Math.max(extent, distance(point, lines[0][0]));
  if (extent < 8 || extent > 115) return "";
  const input = shape(lines);
  const scores = asciiTemplates
    .filter((p) => p.shape.paths.length === lines.length)
    .map((p) => ({ text: p.source, error: match(input, p.shape) }))
    .sort((a, b) => a.error - b.error);
  const [first, second] = scores;
  return first &&
    first.error < 0.066 &&
    (!second || second.error - first.error > 0.023)
    ? first.text
    : "";
}
