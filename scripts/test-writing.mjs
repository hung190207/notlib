import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

// Run against the same TypeScript modules that handle pen input in the reader.
const bundle = await build({
  stdin: {
    contents: [
      "lib/eraser",
      "lib/pen",
      "lib/math-ink",
      "lib/notebook-math",
      "lib/ink-classifier",
      "lib/board-storage",
      "lib/note-store",
    ]
      .map((p) => 'export * from "./' + p + '";')
      .join("\n"),
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const {
  eraserHits,
  strokeOutline,
  projectInk,
  penEquation,
  notebookRuns,
  toLatex,
  scoreGlyph,
  packBoard,
  openBoard,
  NoteStore,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
let serial = 0;
function ink(points) {
  return { id: String(++serial), type: "ink", color: "#244c3b", points };
}
const line = ink([
    [40, 50, 0.1],
    [380, 50, 0.9],
  ]),
  distant = ink([
    [250, 190],
    [270, 200],
  ]);
const tested = new Set();
eraserHits(
  [line, distant],
  { x: 130, y: 20 },
  { x: 130, y: 80 },
  1000,
  1000,
  new Map(),
  new Set(),
  tested,
);
assert.deepEqual([...tested], [line.id]);
const label = {
  type: "label",
  id: "label",
  text: "x",
  x: 0,
  y: 0,
  color: "#244c3b",
  sources: [line.id],
};
eraserHits(
  [line, label],
  { x: 8, y: 0 },
  { x: 8, y: 70 },
  1000,
  1000,
  new Map([["label", { left: 0, right: 18, top: 22, bottom: 50 }]]),
  new Set([line.id]),
  tested,
);
assert(tested.has("label") && tested.has(line.id));
const deep = { ...line, offsetY: 45, sheetRatio: 3.5 };
assert.equal(strokeOutline(deep, 500, 400), strokeOutline(deep, 500, 10000));
assert.equal(projectInk(deep, 500, 10000).points[0][1], 2258.75);
const deepHit = new Set();
eraserHits(
  [deep],
  { x: 60, y: 22560 },
  { x: 60, y: 22620 },
  500,
  540,
  new Map(),
  new Set(),
  deepHit,
);
assert(deepHit.has(deep.id));

const cs = [
    [14, 88],
    [48, 9],
    [86, 88],
  ],
  bar = [
    [28, 64],
    [70, 64],
  ];
const A = (dx, dy, f = 1) =>
  [cs, bar].map((p) => ink(p.map(([x, y]) => [x * f + dx, y * f + dy])));
const plus = (x, y) => [
  ink([
    [x - 17, y],
    [x + 17, y],
  ]),
  ink([
    [x, y - 17],
    [x, y + 17],
  ]),
];
const frac = [
  ...A(80, 0, 0.42),
  ink([
    [78, 41],
    [125, 42],
  ]),
  ...A(80, 45, 0.42),
];
const root = ink([
  [0, 55],
  [13, 46],
  [27, 83],
  [44, 13],
  [95, 13],
]);
const never = async () => ({ text: "", confident: false });
assert.equal(
  await penEquation(
    [...A(-30, 15, 0.5), ...plus(50, 42), ...frac],
    1000,
    1000,
    never,
  ),
  "A + \\frac{A}{A}",
);
assert.equal(
  await penEquation(
    [root, ...A(48, 20, 0.43), ...plus(119, 45), ...A(143, 18, 0.55)],
    1000,
    1000,
    never,
  ),
  "\\sqrt{A} + A",
);
const cross = [
  ink([
    [10, 40],
    [54, 88],
  ]),
  ink([
    [10, 88],
    [54, 40],
  ]),
];
assert.equal(
  await penEquation([...cross, ...A(57, 15, 0.28)], 1000, 1000, never),
  "x^{A}",
);
assert.equal(toLatex("sqrt(25) <= frac(1,2)"), "\\sqrt{25} \\leq \\frac{1}{2}");
assert.equal(notebookRuns("sqrt(25)")[0].text, "\\sqrt{25}");
assert.equal(toLatex("√25 + √π"), "\\sqrt{25} + \\sqrt{\\pi}");
assert.equal(toLatex("\\text{A -> B}"), "\\text{A -> B}");
const net = {
  model: JSON.parse(readFileSync("public/vendor/ink/glyphs.json")),
  weights: new Int8Array(readFileSync("public/vendor/ink/glyphs.bin")),
};
assert(net.model.labels.length > 100);
const prediction = scoreGlyph(A(0, 0), 1000, 1000, net);
assert(prediction.slice(0, 2).some((p) => p.text === "A"));

const memory = new Map();
let writes = 0;
globalThis.fetch = async (path, options = {}) => {
  if (options.method === "PUT") {
    memory.set(path, JSON.parse(options.body));
    writes++;
    return Response.json({ saved: true });
  }
  return Response.json(memory.get(path));
};
const board = {
  text: "",
  marks: Array.from({ length: 1305 }, (_, i) => ({ ...line, id: String(i) })),
};
const known = new Set(),
  packet = await packBoard("example", board, known);
assert(packet.parts.length > 1 && packet.body.marks.length === 0);
assert.deepEqual(
  (await openBoard("example", { ...packet, revision: 5 }, known)).body,
  board,
);
const count = writes;
await packBoard("example", { ...board, marks: [...board.marks, line] }, known);
assert.equal(writes, count + 1);
const store = new NoteStore(null);
const key = "0/notebook",
  second = store.addSheet(key),
  third = store.addSheet(key);
store.edit(key + "-" + second, { text: "page two", marks: [line] });
assert.deepEqual(store.get(key).body.sheets, [second, third]);
assert.equal(store.get(key + "-" + second).body.text, "page two");
assert.equal(store.get(key + "-" + third).body.text, "");
assert.equal(store.get("1/notebook").body.sheets, undefined);
console.log(
  "PASS eraser, deep-board coordinates, fractions inside expressions, radicals, scripts, keyboard math, local model, board chunks and independent papers.",
);
