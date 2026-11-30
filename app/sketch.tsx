"use client";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
} from "react";
import { LoaderCircle } from "lucide-react";
import type { Ink, Label, NoteKind, NoteBody, Point } from "@/lib/types";
import { eraserHits, type Position, type Edges } from "@/lib/eraser";
import { bounds, recognize } from "@/lib/handwriting";
import { penEquation, type OcrResult } from "@/lib/math-ink";
import { readText, readGlyph } from "@/lib/text-ink";
import { toLatex } from "@/lib/notebook-math";
import {
  appendSample,
  defaultPen,
  loadPen,
  samplePoint,
  strokeOutline,
  projectInk,
  inkPageExtent,
  type PenSettings,
  type PenTool,
} from "@/lib/pen";
import { useLanguage } from "./language";
import { Modal } from "./parts";
import { Formula } from "./formula";
import NotebookText, { type Selection } from "./notebook-text";
import PenTools from "./pen-tools";

type Draft = Pick<
  Label,
  | "x"
  | "y"
  | "color"
  | "text"
  | "format"
  | "sources"
  | "sheetRatio"
  | "fontScale"
  | "offsetY"
> & { id?: string; inline?: Selection };
type Batch = {
  id: string;
  tool: PenTool;
  color: string;
  run: number;
  label?: string;
};
type Contact = {
  pointer: number;
  pointerType: string;
  ink: Ink;
  tool: PenTool;
  rect: DOMRect;
  batch: Batch | null;
};
type Feedback =
  | "waiting"
  | "reading"
  | "text"
  | "math"
  | "kept"
  | "saved"
  | "restored"
  | "";
const messages = {
  waiting: [
    "Tạm dừng bút để nhận dạng…",
    "Pause briefly to recognize your writing…",
  ],
  reading: ["Đang nhận dạng…", "Recognizing…"],
  text: ["Đã chuyển thành chữ.", "Handwriting converted to text."],
  math: ["Đã chuyển thành LaTeX.", "Converted to LaTeX."],
  kept: ["Đã giữ nét gốc.", "Original ink kept."],
  saved: ["Đã lưu.", "Saved."],
  restored: ["Đã khôi phục nét gốc.", "Original ink restored."],
};
const StrokeShape = memo(function StrokeShape({
  stroke,
  w,
  h,
}: {
  stroke: Ink;
  w: number;
  h: number;
}) {
  return <path d={strokeOutline(stroke, w, h)} fill={stroke.color} />;
});
function hiddenInk(body: NoteBody) {
  return new Set(
    body.marks.flatMap((m) => (m.type === "label" ? (m.sources ?? []) : [])),
  );
}
export default function Sketch({
  kind,
  body,
  edit,
}: {
  kind: NoteKind;
  body: NoteBody;
  edit: (n: NoteBody) => void;
}) {
  const { t, lang } = useLanguage();
  const [prefs, setPrefs] = useState<PenSettings>(defaultPen);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<Feedback>("");
  const [suggestion, setSuggestion] = useState<Draft | null>(null);
  const [active, setActive] = useState<Ink | null>(null);
  const [busy, setBusy] = useState(0);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const scroller = useRef<HTMLDivElement>(null);
  const [visibleHeight, setVisibleHeight] = useState(540);
  const [boardRoom, setBoardRoom] = useState(0);
  const [erasingIds, setErasingIds] = useState<Set<string> | null>(null);
  const erasing = useRef<{
    pointer: number;
    last: Position;
    removed: Set<string>;
    labels: Map<string, Edges>;
  } | null>(null);
  const recentlyRead = useRef<{ group: Batch; at: number } | null>(null);
  const pan = useRef<{ y: number; scroll: number } | null>(null);
  const previousTool = useRef<PenTool>("auto");
  const sheet = useRef<HTMLDivElement>(null),
    current = useRef(body),
    batch = useRef<Batch | null>(null),
    contact = useRef<Contact | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    frame = useRef<number | null>(null);
  const generation = useRef(0),
    mounted = useRef(true),
    lastStylus = useRef(-Infinity);
  const undo = useRef<NoteBody[]>([]),
    redo = useRef<NoteBody[]>([]),
    typedAt = useRef(0);
  const selection = useRef<Selection>({
    start: body.text.length,
    end: body.text.length,
  });
  const prefsRef = useRef(prefs);
  const pen = prefs.mode === "pen";
  const tool: PenTool =
    kind === "board" && prefs.tool === "math" ? "auto" : prefs.tool;
  const extent = useMemo(() => inkPageExtent(body.marks), [body.marks]);
  const hidden = useMemo(() => hiddenInk(body), [body]);
  current.current = body;
  const legacyHeight = kind === "board" ? Math.max(540, visibleHeight) : size.h;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight) setVisibleHeight(el.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  function growBoard() {
    const el = scroller.current;
    if (
      kind === "board" &&
      el &&
      el.scrollHeight - el.clientHeight - el.scrollTop <
        Math.max(180, el.clientHeight * 0.65)
    )
      setBoardRoom(
        Math.ceil(el.scrollHeight + Math.max(640, el.clientHeight * 1.5)),
      );
  }
  function clearTimer() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  useEffect(() => {
    mounted.current = true;
    const saved = loadPen();
    setPrefs(saved);
    prefsRef.current = saved;
    return () => {
      mounted.current = false;
      generation.current++;
      clearTimer();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, []);
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height)
        setSize((v) =>
          v.w === r.width && v.h === r.height ? v : { w: r.width, h: r.height },
        );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  function save(next: NoteBody, typing = false) {
    const now = Date.now();
    if (!typing || now - typedAt.current > 750) {
      undo.current.push(current.current);
      if (undo.current.length > 40) undo.current.shift();
    }
    typedAt.current = typing ? now : 0;
    redo.current = [];
    current.current = next;
    edit(next);
  }
  function cancelRecognition() {
    generation.current++;
    recentlyRead.current = null;
    clearTimer();
    batch.current = null;
    setSuggestion(null);
    setStatus("");
  }
  function history(back: boolean) {
    const from = back ? undo.current : redo.current,
      to = back ? redo.current : undo.current;
    let next = from.pop();
    if (!next && back && pen) {
      // A stroke is still undoable when a saved sheet has just been reopened.
      const b = current.current;
      const last = b.marks.findLast(
        (m) => m.type === "ink" || !m.sources?.length,
      );
      if (last)
        next = {
          ...b,
          marks: b.marks.filter(
            (m) =>
              m.id !== last.id &&
              !(m.type === "label" && m.sources?.includes(last.id)),
          ),
        };
    }
    if (!next) return;
    cancelRecognition();
    typedAt.current = 0;
    to.push(current.current);
    if (current.current.sheets)
      next = { ...next, sheets: current.current.sheets };
    current.current = next;
    edit(next);
  }
  function change(value: Partial<PenSettings>) {
    if (contact.current || erasing.current) return;
    if (value.mode || value.tool || value.color) {
      cancelRecognition();
    }
    const next = { ...prefsRef.current, ...value };
    prefsRef.current = next;
    setPrefs(next);
    try {
      localStorage.setItem("notlib.pen", JSON.stringify(next));
    } catch {}
  }
  function toggleEraser() {
    if (tool !== "eraser") previousTool.current = tool;
    change({
      mode: "pen",
      tool: tool === "eraser" && pen ? previousTool.current : "eraser",
    });
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        el?.closest("input,textarea,select,[contenteditable=true]") ||
        !sheet.current?.getClientRects().length ||
        contact.current ||
        erasing.current
      )
        return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z") {
        e.preventDefault();
        history(!e.shiftKey);
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        key === "e" &&
        !e.repeat
      ) {
        e.preventDefault();
        toggleEraser();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function eraseAt(
    e: Pick<PointerEvent, "clientX" | "clientY">,
    rect: DOMRect,
  ) {
    const drag = erasing.current;
    if (!drag) return;
    const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const before = drag.removed.size;
    eraserHits(
      current.current.marks,
      drag.last,
      point,
      rect.width,
      legacyHeight,
      drag.labels,
      hidden,
      drag.removed,
    );
    drag.last = point;
    if (drag.removed.size !== before) setErasingIds(new Set(drag.removed));
  }
  function beginErasing(e: ReactPointer<SVGSVGElement>, rect: DOMRect) {
    cancelRecognition();
    const labels = new Map<string, Edges>();
    for (const el of sheet.current!.querySelectorAll<HTMLElement>(
      "[data-label-id]",
    )) {
      const b = el.getBoundingClientRect();
      labels.set(el.dataset.labelId!, {
        left: b.left - rect.left,
        top: b.top - rect.top,
        right: b.right - rect.left,
        bottom: b.bottom - rect.top,
      });
    }
    erasing.current = {
      pointer: e.pointerId,
      last: { x: e.clientX - rect.left, y: e.clientY - rect.top },
      removed: new Set(),
      labels,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    eraseAt(e.nativeEvent, rect);
  }
  function applyLabel(d: Draft, automatic = false) {
    const b = current.current,
      text = (d.format === "math" ? toLatex(d.text) : d.text.trim()).slice(
        0,
        1500,
      );
    if (!text) return;
    if (d.inline) {
      const at = Math.min(d.inline.start, b.text.length),
        end = Math.min(d.inline.end, b.text.length);
      const insertion = "\\(" + text + "\\)";
      if (b.text.length - end + at + insertion.length > 160000) return;
      save({ ...b, text: b.text.slice(0, at) + insertion + b.text.slice(end) });
      selection.current = {
        start: at + insertion.length,
        end: at + insertion.length,
      };
      setDraft(null);
      setStatus("saved");
      return;
    }
    if (
      d.sources &&
      !d.sources.every((id) =>
        b.marks.some((m) => m.type === "ink" && m.id === id),
      )
    )
      return;
    const label: Label = {
      type: "label",
      id: d.id ?? crypto.randomUUID(),
      x: d.x,
      y: d.y,
      color: d.color,
      text,
      ...(d.format ? { format: d.format } : {}),
      ...(d.fontScale ? { fontScale: d.fontScale } : {}),
      ...(d.offsetY ? { offsetY: d.offsetY } : {}),
      ...(d.sheetRatio ? { sheetRatio: d.sheetRatio } : {}),
      ...(d.sources ? { sources: d.sources } : {}),
    };
    const existing = b.marks.find((m) => m.id === label.id);
    const next = {
      ...b,
      marks: existing
        ? b.marks.map((m) => (m.id === label.id ? label : m))
        : [...b.marks, label],
    };
    if (automatic) {
      // Recognition belongs to the drawn stroke. Undo must remove writing on the first press.
      const add = (snapshot: NoteBody) =>
        d.sources?.every((id) => snapshot.marks.some((m) => m.id === id))
          ? { ...snapshot, marks: [...snapshot.marks, label] }
          : snapshot;
      undo.current = undo.current.map(add);
      current.current = next;
      edit(next);
    } else save(next);
    return label;
  }
  function restore(label: Draft) {
    if (!label.id) return;
    cancelRecognition();
    const b = current.current;
    save({ ...b, marks: b.marks.filter((m) => m.id !== label.id) });
    setDraft(null);
    setStatus(label.sources?.length ? "restored" : "saved");
  }
  function launch(g: Batch) {
    if (batch.current?.id === g.id) batch.current = null;
    const rawStrokes = current.current.marks.filter(
      (m): m is Ink => m.type === "ink" && m.group === g.id,
    );
    if (!rawStrokes.length || !sheet.current) return;
    const { width: w, height: h } = sheet.current.getBoundingClientRect();
    if (!w || !h) return;
    const strokes = rawStrokes.map((s) => projectInk(s, w, h));
    const box = bounds(strokes);
    const yUnits = (box.top * h) / (1000 * w);
    const source: Draft = {
      x: box.left,
      sheetRatio: kind === "board" ? 1 : h / w,
      offsetY: kind === "board" ? Math.floor(yUnits) : undefined,
      y: kind === "board" ? (yUnits - Math.floor(yUnits)) * 1000 : box.top,
      fontScale: Math.min(
        490,
        (Math.max(
          15,
          Math.min(58, (((box.bottom - box.top) * h) / 1000) * 1.18),
        ) *
          1000) /
          w,
      ),
      color: g.color,
      text: "",
      sources: strokes.map((s) => s.id),
    };
    const version = generation.current,
      run = ++g.run;
    recentlyRead.current = { group: g, at: performance.now() };
    const valid = () =>
      mounted.current &&
      version === generation.current &&
      run === g.run &&
      rawStrokes.every((s) => current.current.marks.includes(s));
    const ocr = (ink: Ink[]) => recognize(ink, w, h, lang);
    setStatus("reading");
    setBusy((n) => n + 1);
    void (async () => {
      let text = "",
        format: Label["format"],
        guess = "";
      if (g.tool === "math") {
        const results = new Map<string, OcrResult>();
        const lookup = async (group: Ink[]): Promise<OcrResult> => {
          const key = group.map((s) => s.id).join(",");
          const cached = results.get(key);
          if (cached) return cached;
          const value = await evaluate(group);
          results.set(key, value);
          return value;
        };
        const evaluate = async (group: Ink[]): Promise<OcrResult> => {
          const glyph = await readGlyph(group, w, h, true);
          if (glyph.confident || glyph.keepInk) return glyph;
          const fallback = await ocr(group);
          return fallback.confident &&
            /^[0-9a-zA-Z+*/=().,<>^_ -]+$/.test(fallback.text)
            ? fallback
            : glyph;
        };
        text = await penEquation(strokes, w, h, lookup);
        if (!text && valid())
          guess = await penEquation(strokes, w, h, async (group) => {
            const r = await lookup(group);
            return { ...r, confident: !r.keepInk && !!r.text };
          });
        format = "math";
      } else {
        const result = await readText(strokes, w, h, lang);
        guess = result.text;
        if (result.confident) text = guess;
      }
      if (!valid()) return;
      if (text) {
        const label = applyLabel({ ...source, text, format }, true);
        if (label) {
          g.label = label.id;
          setSuggestion(label);
          setStatus(format ? "math" : "text");
        }
      } else {
        setSuggestion({
          ...source,
          text: guess,
          format: g.tool === "math" ? "math" : undefined,
        });
        setStatus("kept");
      }
    })()
      .catch(() => {
        if (valid()) {
          setSuggestion({
            ...source,
            format: g.tool === "math" ? "math" : undefined,
          });
          setStatus("kept");
        }
      })
      .finally(() => {
        if (mounted.current) setBusy((n) => Math.max(0, n - 1));
      });
  }
  function startBatch(p: Point, rect: DOMRect): Batch | null {
    clearTimer();
    if (tool === "ink") return null;
    const recent = recentlyRead.current;
    const last =
      batch.current ??
      (recent &&
      performance.now() - recent.at < 2750 &&
      recent.group.tool === tool &&
      recent.group.color === prefs.color
        ? recent.group
        : null);
    if (last) {
      const prev = current.current.marks.filter(
        (m): m is Ink => m.type === "ink" && m.group === last.id,
      );
      if (prev.length) {
        const b = bounds(
          prev.map((s) => projectInk(s, rect.width, rect.height)),
        );
        const height = ((b.bottom - b.top) * rect.height) / 1000;
        const dx =
          (Math.max(0, b.left - p[0], p[0] - b.right) * rect.width) / 1000;
        const dy =
          (Math.max(0, b.top - p[1], p[1] - b.bottom) * rect.height) / 1000;
        const sameLine =
          dy <=
          (tool === "math"
            ? Math.max(62, height * 1.4)
            : Math.max(19, height * 0.66));
        if (
          sameLine &&
          dx <= Math.max(27, height * (batch.current ? 1.55 : 0.8)) &&
          prev.length < 90
        ) {
          if (!batch.current) {
            last.run++;
            batch.current = last;
          }
        } else if (batch.current) launch(last);
      }
    }
    if (!batch.current)
      batch.current = {
        id: crypto.randomUUID(),
        tool,
        color: prefs.color,
        run: 0,
      };
    return batch.current;
  }
  function down(e: ReactPointer<SVGSVGElement>) {
    if (e.button === 2) {
      e.preventDefault();
      if (!pen || tool !== "eraser") toggleEraser();
      return;
    }
    if (
      (e.button !== 0 && !(e.pointerType === "pen" && e.button === 5)) ||
      !e.isPrimary ||
      erasing.current
    )
      return;
    if (e.pointerType === "pen") lastStylus.current = performance.now();
    if (
      e.pointerType === "touch" &&
      (performance.now() - lastStylus.current < 850 ||
        e.width > 36 ||
        e.height > 36)
    )
      return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (
      (pen && tool === "eraser") ||
      (e.pointerType === "pen" && e.button === 5)
    ) {
      if (!contact.current) {
        e.preventDefault();
        beginErasing(e, rect);
      }
      return;
    }
    const p = samplePoint(e.nativeEvent, rect);
    if (!pen) {
      if (kind === "board")
        setDraft({
          x: p[0],
          y: p[1],
          sheetRatio: rect.height / rect.width,
          text: "",
          color: prefs.color,
        });
      return;
    }
    const previous = contact.current;
    if (previous) {
      if (e.pointerType !== "pen" || previous.pointerType !== "touch") return;
      contact.current = null;
      if (e.currentTarget.hasPointerCapture(previous.pointer))
        e.currentTarget.releasePointerCapture(previous.pointer);
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const g = startBatch(p, rect);
    // Sample in a nearby band so deep-board coordinates keep subpixel precision.
    const offsetY =
      kind === "board"
        ? Math.max(
            0,
            2 * Math.floor((e.clientY - rect.top) / (2 * rect.width)) - 2,
          )
        : 0;
    const captureRect =
      kind === "board"
        ? new DOMRect(
            rect.left,
            rect.top + offsetY * rect.width,
            rect.width,
            Math.max(6 * rect.width, visibleHeight * 2 + 2 * rect.width),
          )
        : rect;
    const ink: Ink = {
      type: "ink",
      id: crypto.randomUUID(),
      color: prefs.color,
      sheetRatio: captureRect.height / captureRect.width,
      ...(offsetY ? { offsetY } : {}),
      width: prefs.width,
      sensitivity: prefs.sensitivity,
      points: [samplePoint(e.nativeEvent, captureRect)],
      ...(g ? { group: g.id } : {}),
    };
    contact.current = {
      pointer: e.pointerId,
      pointerType: e.pointerType,
      ink,
      rect: captureRect,
      tool,
      batch: g,
    };
    setActive({ ...ink });
  }
  function move(e: ReactPointer<SVGSVGElement>) {
    if (erasing.current?.pointer === e.pointerId) {
      const rect = e.currentTarget.getBoundingClientRect();
      for (const s of e.nativeEvent.getCoalescedEvents?.() ?? [])
        eraseAt(s, rect);
      eraseAt(e.nativeEvent, rect);
      return;
    }
    const c = contact.current;
    if (!c || c.pointer !== e.pointerId) return;
    if (e.pointerType === "pen") lastStylus.current = performance.now();
    const ev = e.nativeEvent,
      samples = ev.getCoalescedEvents?.() ?? [];
    for (const s of samples.length ? samples : [ev])
      appendSample(
        c.ink.points,
        samplePoint(s, c.rect, c.ink.points.at(-1)?.[2]),
      );
    if (frame.current === null)
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (contact.current === c) setActive({ ...c.ink });
      });
  }
  function finish(e: ReactPointer<SVGSVGElement>, cancelled = false) {
    const drag = erasing.current;
    if (drag?.pointer === e.pointerId) {
      if (!cancelled)
        eraseAt(e.nativeEvent, e.currentTarget.getBoundingClientRect());
      erasing.current = null;
      setErasingIds(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
      if (!cancelled && drag.removed.size) {
        const b = current.current;
        save({ ...b, marks: b.marks.filter((m) => !drag.removed.has(m.id)) });
      }
      return;
    }
    const c = contact.current;
    if (!c || c.pointer !== e.pointerId) return;
    if (!cancelled)
      appendSample(
        c.ink.points,
        samplePoint(e.nativeEvent, c.rect, c.ink.points.at(-1)?.[2]),
      );
    if (e.pointerType === "pen") lastStylus.current = performance.now();
    contact.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    setActive(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    const b = current.current;
    if (cancelled) {
      cancelRecognition();
      return;
    }
    const prior = c.batch?.label;
    if (prior && c.batch) c.batch.label = undefined;
    save({
      ...b,
      marks: [
        ...(prior ? b.marks.filter((m) => m.id !== prior) : b.marks),
        c.ink,
      ],
    });
    if (c.batch && !cancelled) {
      setStatus("waiting");
      const g = c.batch;
      timer.current = setTimeout(
        () => {
          timer.current = null;
          launch(g);
        },
        g.tool === "math" ? 2200 : 1450,
      );
    } else {
      batch.current = null;
      setStatus("kept");
    }
  }
  function insert() {
    if (kind === "board") {
      setDraft({
        x: 90,
        y: Math.min(
          990,
          (((scroller.current?.scrollTop ?? 0) + 60) * 1000) / size.h,
        ),
        sheetRatio: size.h / size.w,
        color: prefs.color,
        text: "",
      });
      return;
    }
    const s = selection.current;
    const selected = current.current.text.slice(s.start, s.end);
    setDraft({
      x: 0,
      y: 0,
      color: prefs.color,
      format: "math",
      text: selected.replace(/^\\\(([\s\S]*)\\\)$/, "$1"),
      inline: { ...s },
    });
  }
  const hint = !pen
    ? kind === "board"
      ? t("Chạm vào bảng để thêm chữ.", "Click the board to add text.")
      : t(
          "Gõ ghi chú. Dùng $…$ cho công thức trong dòng.",
          "Type your notes. Use $…$ for inline math.",
        )
    : tool === "eraser"
      ? t(
          "Lướt qua nét để tẩy. Nhấn E để trở lại bút.",
          "Drag across a stroke to erase it. Press E to return to the pen.",
        )
      : tool === "ink"
        ? t(
            "Vẽ tự do. Mọi nét đều được giữ nguyên.",
            "Draw freely. Every stroke stays as drawn.",
          )
        : tool === "math"
          ? t(
              "Viết ký hiệu hoặc biểu thức rồi nhấc bút.",
              "Write a symbol or expression, then lift your pen.",
            )
          : t(
              "Viết và tạm dừng để chỉnh chữ ASCII. Nét khác được giữ lại.",
              "Write, then pause to tidy ASCII text. Other marks stay as ink.",
            );
  const isMath = draft?.format === "math",
    restored = t("Khôi phục nét gốc", "Restore original ink");
  return (
    <div className="sketch">
      <PenTools
        kind={kind}
        prefs={prefs}
        change={change}
        toggleEraser={toggleEraser}
        canUndo={!!undo.current.length || (pen && !!body.marks.length)}
        canRedo={!!redo.current.length}
        undo={() => history(true)}
        redo={() => history(false)}
        insert={insert}
      />
      <div
        className={"note-scroll" + (kind === "board" ? " board-scroll" : "")}
        ref={scroller}
        onScroll={growBoard}
        tabIndex={kind === "board" ? 0 : undefined}
        aria-label={
          kind === "board"
            ? t("Bảng trắng cuộn dọc", "Scrollable whiteboard")
            : undefined
        }
        onTouchStart={(e) => {
          if (kind !== "board" || e.touches.length !== 2) return;
          const c = contact.current;
          if (c?.pointerType === "pen") return;
          if (c?.pointerType === "touch") {
            contact.current = null;
            setActive(null);
          }
          pan.current = {
            y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
            scroll: e.currentTarget.scrollTop,
          };
        }}
        onTouchMove={(e) => {
          if (pan.current && e.touches.length === 2)
            e.currentTarget.scrollTop =
              pan.current.scroll +
              pan.current.y -
              (e.touches[0].clientY + e.touches[1].clientY) / 2;
        }}
        onTouchEnd={(e) => {
          if (e.touches.length < 2) pan.current = null;
        }}
        onTouchCancel={() => {
          pan.current = null;
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!pen || tool !== "eraser") toggleEraser();
        }}
      >
        <div
          className={
            "note-surface " +
            kind +
            (pen
              ? tool === "eraser"
                ? " mode-erase"
                : " mode-write"
              : " mode-type")
          }
          style={
            kind === "board"
              ? {
                  minHeight: Math.ceil(
                    Math.max(
                      boardRoom,
                      2 * visibleHeight,
                      1080,
                      extent * size.w + 160,
                    ),
                  ),
                }
              : extent
                ? { minHeight: Math.max(540, Math.ceil(extent * size.w + 36)) }
                : undefined
          }
          ref={sheet}
        >
          {kind === "notebook" && (
            <NotebookText
              text={body.text}
              keyboard={!pen}
              selection={selection}
              onChange={(text) => save({ ...current.current, text }, true)}
            />
          )}
          {kind === "board" && !body.marks.length && !active && (
            <span className="board-hint">
              {pen
                ? t("Bắt đầu viết ở đây…", "Start writing here…")
                : t(
                    "Chạm vào bảng để thêm chữ.",
                    "Click the board to add text.",
                  )}
            </span>
          )}
          <svg
            className="drawing"
            role="img"
            aria-label={
              kind === "board"
                ? t("Mặt bảng trắng", "Whiteboard canvas")
                : t("Vùng viết tay của sổ", "Notebook pen surface")
            }
            viewBox={"0 0 " + size.w + " " + size.h}
            preserveAspectRatio="none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={(e) => finish(e)}
            onPointerCancel={(e) => finish(e, true)}
            onLostPointerCapture={(e) => finish(e, true)}
          >
            {body.marks.map((m) =>
              m.type === "ink" &&
              !hidden.has(m.id) &&
              !erasingIds?.has(m.id) ? (
                <StrokeShape
                  key={m.id}
                  stroke={m}
                  w={size.w}
                  h={legacyHeight}
                />
              ) : null,
            )}
            {active && <StrokeShape stroke={active} w={size.w} h={size.h} />}
          </svg>
          {body.marks.map(
            (m) =>
              m.type === "label" &&
              !erasingIds?.has(m.id) && (
                <button
                  key={m.id}
                  data-label-id={m.id}
                  type="button"
                  className="board-word"
                  title={
                    m.format === "math"
                      ? t("Sửa LaTeX", "Edit LaTeX")
                      : t("Sửa chữ", "Edit text")
                  }
                  tabIndex={pen ? -1 : 0}
                  style={{
                    color: m.color,
                    fontSize: m.fontScale
                      ? Math.max(10, (m.fontScale * size.w) / 1000)
                      : undefined,
                    maxWidth:
                      "calc(" + (100 - Math.min(96, m.x / 10)) + "% - 2px)",
                    left: Math.min(96, m.x / 10) + "%",
                    top: m.sheetRatio
                      ? (m.offsetY ?? 0) * size.w +
                        (m.y * size.w * m.sheetRatio) / 1000
                      : Math.min(0.97, m.y / 1000) * legacyHeight,
                    pointerEvents: pen ? "none" : "auto",
                  }}
                  onClick={() => setDraft(m)}
                >
                  {m.format === "math" ? <Formula source={m.text} /> : m.text}
                </button>
              ),
          )}
        </div>
      </div>
      <div className="ink-status" aria-live="polite">
        {busy > 0 && <LoaderCircle className="spin" />}
        {status ? t(messages[status][0], messages[status][1]) : hint}
        {status === "waiting" && batch.current && (
          <button
            type="button"
            className="text-link"
            onClick={() => {
              const g = batch.current;
              if (g) {
                clearTimer();
                launch(g);
              }
            }}
          >
            {t("Nhận dạng ngay", "Recognize now")}
          </button>
        )}
        {suggestion && !suggestion.id && suggestion.text && (
          <button
            className="text-link candidate"
            type="button"
            onClick={() => {
              const label = applyLabel(suggestion);
              if (label) {
                setSuggestion(label);
                setStatus(label.format ? "math" : "text");
              }
            }}
          >
            {t("Dùng", "Use")}{" "}
            {suggestion.format ? (
              <Formula source={suggestion.text} />
            ) : (
              suggestion.text
            )}
          </button>
        )}
        {suggestion && (
          <button
            type="button"
            className="text-link"
            onClick={() => setDraft(suggestion)}
          >
            {suggestion.format === "math"
              ? t("Sửa LaTeX", "Edit LaTeX")
              : t("Sửa chữ", "Edit text")}
          </button>
        )}
        {suggestion?.id && suggestion.sources && (
          <button
            type="button"
            className="text-link"
            onClick={() => restore(suggestion)}
          >
            {restored}
          </button>
        )}
      </div>
      {draft && (
        <Modal
          title={
            isMath
              ? t("Công thức LaTeX", "LaTeX formula")
              : draft.id || draft.sources
                ? t("Sửa chữ", "Edit text")
                : t("Thêm chữ", "Add text")
          }
          close={() => setDraft(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const label = applyLabel(draft);
              if (label) {
                setDraft(null);
                setSuggestion(label.sources ? label : null);
                setStatus("saved");
              }
            }}
          >
            <label htmlFor="mark-input">
              {isMath ? t("Mã LaTeX", "LaTeX source") : t("Nội dung", "Text")}
            </label>
            <textarea
              className={"plain-input " + (isMath ? "tex-input" : "hand-input")}
              id="mark-input"
              autoFocus
              value={draft.text}
              placeholder={isMath ? "\\frac{a}{b}" : undefined}
              maxLength={1500}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            />
            {isMath && (
              <div className="formula-proof">
                <div>{t("Xem trước", "Preview")}</div>
                {draft.text && <Formula source={toLatex(draft.text)} display />}
              </div>
            )}
            <div className="dialog-actions">
              {draft.id && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => restore(draft)}
                >
                  {draft.sources?.length
                    ? restored
                    : t("Xóa chữ", "Delete text")}
                </button>
              )}
              <button
                type="button"
                className="outline"
                onClick={() => setDraft(null)}
              >
                {t("Hủy")}
              </button>
              <button className="primary" disabled={!draft.text.trim()}>
                {draft.inline ? t("Chèn", "Insert") : t("Lưu", "Save")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
