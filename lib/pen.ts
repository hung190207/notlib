import type { Ink, Mark, Point } from "./types";

export type WritingMode = "keyboard" | "pen";
export type PenTool = "auto" | "ink" | "math" | "eraser";
export type PenSettings = {
  mode: WritingMode;
  tool: PenTool;
  color: string;
  width: number;
  sensitivity: number;
};
export const defaultPen: PenSettings = {
  mode: "keyboard",
  tool: "auto",
  color: "#244c3b",
  width: 3,
  sensitivity: 0.8,
};
export function loadPen(): PenSettings {
  try {
    const value = JSON.parse(localStorage.getItem("notlib.pen") || "null");
    if (!value) return defaultPen;
    return {
      mode: value.mode === "pen" ? "pen" : "keyboard",
      tool:
        value.tool === "ink" || value.tool === "math" || value.tool === "eraser"
          ? value.tool
          : "auto",
      color:
        typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color)
          ? value.color
          : defaultPen.color,
      width: Number.isFinite(value.width)
        ? Math.min(12, Math.max(1, value.width))
        : defaultPen.width,
      sensitivity: Number.isFinite(value.sensitivity)
        ? Math.min(1, Math.max(0, value.sensitivity))
        : defaultPen.sensitivity,
    };
  } catch {
    return defaultPen;
  }
}
export function penWidth(point: Point, width = 2.7, sensitivity = 0) {
  const pressure = point[2] ?? 0.5;
  return width * (1 + sensitivity * (pressure * 1.84 - 0.92));
}
export function samplePoint(
  e: Pick<PointerEvent, "clientX" | "clientY" | "pressure" | "pointerType">,
  rect: DOMRect,
  lastPressure?: number,
): Point {
  const coord = (value: number) =>
    Math.round(Math.max(0, Math.min(1000, value)) * 10) / 10;
  const pressure =
    e.pointerType === "pen" && Number.isFinite(e.pressure)
      ? e.pressure === 0 && lastPressure !== undefined
        ? lastPressure
        : e.pressure
      : 0.5;
  return [
    coord((1000 * (e.clientX - rect.left)) / rect.width),
    coord((1000 * (e.clientY - rect.top)) / rect.height),
    Math.round(Math.max(0, Math.min(1, pressure)) * 100) / 100,
  ];
}
export function appendSample(points: Point[], point: Point) {
  const prev = points.at(-1);
  if (!prev) {
    points.push(point);
    return;
  }
  const distance = Math.hypot(point[0] - prev[0], point[1] - prev[1]);
  if (distance < 0.12) {
    if ((point[2] ?? 0) > (prev[2] ?? 0)) prev[2] = point[2];
  } else if (
    points.length < 7999 &&
    (distance >= 0.65 || Math.abs((point[2] ?? 0) - (prev[2] ?? 0)) >= 0.02)
  ) {
    points.push(point);
  }
}
// New marks use the page width as a common unit on both axes. Older marks keep their original coordinate convention.
export function projectInk(stroke: Ink, width: number, height: number): Ink {
  if (!stroke.sheetRatio || !height) return stroke;
  const factor = (width * stroke.sheetRatio) / height;
  const offset = ((stroke.offsetY ?? 0) * width * 1000) / height;
  return {
    ...stroke,
    offsetY: 0,
    sheetRatio: height / width,
    points: stroke.points.map(
      ([x, y, p]): Point =>
        p === undefined
          ? [x, y * factor + offset]
          : [x, y * factor + offset, p],
    ),
  };
}
export function inkPageExtent(marks: Mark[]) {
  let units = 0;
  for (const mark of marks) {
    if (!mark.sheetRatio) continue;
    const bottom =
      mark.type === "label"
        ? mark.y
        : mark.points.reduce((max, point) => Math.max(max, point[1]), 0);
    units = Math.max(
      units,
      (mark.offsetY ?? 0) + (bottom * mark.sheetRatio) / 1000,
    );
  }
  return units;
}
type Pixel = [number, number];
const pair = ([x, y]: Pixel) => x.toFixed(2) + " " + y.toFixed(2);
// Construct the two edges in screen space so the nib stays round as the split pane resizes.
export function strokeOutline(stroke: Ink, w: number, h: number) {
  const points = stroke.points;
  if (!points.length || !w || !h) return "";
  const drawnHeight = stroke.sheetRatio ? w * stroke.sheetRatio : h;
  const centers: Pixel[] = points.map(([x, y]) => [
    (x * w) / 1000,
    (y * drawnHeight) / 1000 + (stroke.offsetY ?? 0) * w,
  ]);
  const radii = points.map(
    (p) => penWidth(p, stroke.width, stroke.sensitivity) / 2,
  );
  const first = centers[0],
    r = radii[0];
  if (centers.length === 1) {
    return (
      "M" +
      pair([first[0] - r, first[1]]) +
      "a" +
      r +
      " " +
      r +
      " 0 1 0 " +
      2 * r +
      " 0a" +
      r +
      " " +
      r +
      " 0 1 0 " +
      -2 * r +
      " 0Z"
    );
  }
  const left: Pixel[] = [],
    right: Pixel[] = [];
  for (let i = 0; i < centers.length; i++) {
    const [x, y] = centers[i],
      previous = centers[Math.max(0, i - 1)],
      next = centers[Math.min(centers.length - 1, i + 1)];
    const dx = next[0] - previous[0],
      dy = next[1] - previous[1],
      length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * radii[i],
      ny = (dx / length) * radii[i];
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  }
  const cap = (radius: number, to: Pixel) =>
    "A" + radius.toFixed(2) + " " + radius.toFixed(2) + " 0 0 0 " + pair(to);
  right.reverse();
  return (
    "M" +
    left.map(pair).join("L") +
    cap(radii.at(-1)!, right[0]) +
    "L" +
    right.map(pair).join("L") +
    cap(r, left[0]) +
    "Z"
  );
}
