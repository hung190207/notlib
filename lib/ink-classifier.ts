import type { Ink } from "./types";

type XY = [number, number];
type Layer = { input: number; output: number; scale: number; bias: number[] };
export type InkModel = { labels: string[]; layers: Layer[] };
type Loaded = { model: InkModel; weights: Int8Array };
let loading: Promise<Loaded> | undefined;
function load() {
  return (loading ??= Promise.all(
    ["glyphs.json", "glyphs.bin"].map(async (name) => {
      const response = await fetch("/vendor/ink/" + name);
      if (!response.ok) throw Error("Ink model unavailable");
      return response;
    }),
  )
    .then(async ([meta, bytes]) => {
      const model: InkModel = await meta.json();
      const weights = new Int8Array(await bytes.arrayBuffer());
      if (
        weights.length !==
        model.layers.reduce((n, l) => n + l.input * l.output, 0)
      )
        throw Error("Incomplete ink model");
      return { model, weights };
    })
    .catch((error) => {
      loading = undefined;
      throw error;
    }));
}

// Keep pixel splats and temporal sampling in sync with scripts/train-ink.py.
export function glyphFeatures(strokes: Ink[], width: number, height: number) {
  const paths = strokes.map((s) =>
    s.points.map(([x, y]): XY => [(x * width) / 1000, (y * height) / 1000]),
  );
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const path of paths)
    for (const [x, y] of path) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  const w = right - left,
    h = bottom - top,
    scale = Math.max(w, h, 1);
  const features = new Float32Array(271);
  const points: XY[] = [],
    connected: number[] = [];
  for (const path of paths) {
    if (!path.length) continue;
    const lengths = [0];
    for (let i = 1; i < path.length; i++)
      lengths.push(
        lengths[i - 1] +
          Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]),
      );
    const length = lengths.at(-1)!,
      steps = Math.ceil((length / scale) * 28);
    let edge = 1;
    for (let t = 0; t <= steps; t++) {
      const at = steps ? (t * length) / steps : 0;
      while (edge < path.length - 1 && lengths[edge] < at) edge++;
      const a = path[edge - 1],
        b = path[edge] ?? a;
      const k =
        (at - lengths[edge - 1]) /
        ((lengths[edge] ?? 0) - lengths[edge - 1] || 1);
      const x = (a[0] + k * (b[0] - a[0]) - (left + right) * 0.5) / scale,
        y = (a[1] + k * (b[1] - a[1]) - (top + bottom) * 0.5) / scale;
      points.push([x, y]);
      connected.push(t === 0 ? 0 : 0.5);
      const px = (x + 0.5) * 11 + 1,
        py = (y + 0.5) * 11 + 1,
        ix = Math.floor(px),
        iy = Math.floor(py);
      for (let dx = 0; dx <= 1; dx++)
        for (let dy = 0; dy <= 1; dy++)
          features[(iy + dy) * 14 + ix + dx] +=
            Math.abs(1 - dx - (px - ix)) * Math.abs(1 - dy - (py - iy)) * 0.65;
    }
  }
  for (let i = 0; i < 196; i++) features[i] = Math.min(1, features[i]);
  for (let i = 0; i < 24; i++) {
    const j = Math.round(((points.length - 1) * i) / 23);
    features.set(points[j], 196 + 2 * i);
    features[244 + i] = connected[j];
  }
  features.set([w / scale, h / scale, Math.min(6, paths.length) * 0.2], 268);
  return features;
}
export function scoreGlyph(
  strokes: Ink[],
  w: number,
  h: number,
  { model, weights }: Loaded,
) {
  let input: Float32Array<ArrayBufferLike> = glyphFeatures(strokes, w, h),
    offset = 0;
  for (let i = 0; i < model.layers.length; i++) {
    const layer = model.layers[i],
      next = new Float32Array(layer.output);
    for (let j = 0; j < next.length; j++) {
      let value = 0;
      for (let k = 0; k < input.length; k++)
        value += weights[offset++] * input[k];
      value = value * layer.scale + layer.bias[j];
      next[j] = i === model.layers.length - 1 ? value : Math.max(0, value);
    }
    input = next;
  }
  const max = Math.max(...input);
  const probabilities = input.map((v) => Math.exp(v - max)),
    total = probabilities.reduce((a, b) => a + b, 0);
  return model.labels
    .map((text, i) => ({ text, score: probabilities[i] / total }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}
export async function classifyGlyph(strokes: Ink[], w: number, h: number) {
  if (!strokes.length || strokes.length > 8) return [];
  try {
    return scoreGlyph(strokes, w, h, await load());
  } catch {
    return [];
  }
}
