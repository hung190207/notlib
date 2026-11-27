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
import { bounds, recognize } from "@/lib/handwriting";
import { penAscii, penEquation, penSymbol } from "@/lib/math-ink";
import { mathGlyph, toLatex } from "@/lib/notebook-math";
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
  "x" | "y" | "color" | "text" | "format" | "sources" | "sheetRatio"
> & { id?: string; inline?: Selection };
type Batch = { id: string; tool: PenTool; color: string };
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
    clearTimer();
    batch.current = null;
    setSuggestion(null);
    setStatus("");
  }
  function history(back: boolean) {
    const from = back ? undo.current : redo.current,
      to = back ? redo.current : undo.current;
    const next = from.pop();
    if (!next) return;
    cancelRecognition();
    typedAt.current = 0;
    to.push(current.current);
    current.current = next;
    edit(next);
  }
  function change(value: Partial<PenSettings>) {
    if (contact.current) return;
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
  function applyLabel(d: Draft) {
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
      ...(d.sheetRatio ? { sheetRatio: d.sheetRatio } : {}),
      ...(d.sources ? { sources: d.sources } : {}),
    };
    const existing = b.marks.find((m) => m.id === label.id);
    save({
      ...b,
      marks: existing
        ? b.marks.map((m) => (m.id === label.id ? label : m))
        : [...b.marks, label],
    });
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
    const box = bounds(strokes),
      width = ((box.right - box.left) * w) / 1000,
      height = ((box.bottom - box.top) * h) / 1000;
    const source: Draft = {
      x: box.left,
      sheetRatio: h / w,
      y: box.top,
      color: g.color,
      text: "",
      sources: strokes.map((s) => s.id),
    };
    const version = generation.current;
    const valid = () =>
      mounted.current &&
      version === generation.current &&
      rawStrokes.every((s) => current.current.marks.includes(s));
    const ocr = (ink: Ink[]) => recognize(ink, w, h, lang);
    setStatus("reading");
    setBusy((n) => n + 1);
    void (async () => {
      let text = "",
        format: Label["format"],
        guess = "";
      if (g.tool === "math") {
        text = await penEquation(strokes, w, h, ocr);
        if (text) format = "math";
      } else if (
        height <= Math.max(80, Math.min(148, h * 0.24)) &&
        width <= w * 0.96 &&
        strokes.length <= 100
      ) {
        const math = penSymbol(strokes, w, h, false);
        const lone = strokes.length === 1 ? strokes[0].points : null;
        const largeLoop =
          lone &&
          Math.min(width, height) > 55 &&
          Math.hypot(
            ((lone[0][0] - lone.at(-1)![0]) * w) / 1000,
            ((lone[0][1] - lone.at(-1)![1]) * h) / 1000,
          ) <
            Math.max(width, height) * 0.16;
        if (math && kind === "notebook") {
          text = math;
          format = "math";
        } else if (!math && !largeLoop && (width > 3 || height > 3)) {
          const operator = penSymbol(strokes, w, h, true);
          if (["+", "-", "=", "<", ">", "/"].includes(operator))
            text = operator;
          else {
            const vector = penAscii(strokes, w, h);
            const read = vector
              ? { text: vector, confident: true }
              : await ocr(strokes);
            guess = read.text.trim();
            if (read.confident && /^[\x20-\x7e]+$/.test(guess)) text = guess;
            if (
              read.confident &&
              kind === "notebook" &&
              [...guess].length === 1 &&
              mathGlyph(guess)
            ) {
              text = toLatex(guess);
              format = "math";
            }
          }
        }
      }
      if (!valid()) return;
      if (text) {
        const label = applyLabel({ ...source, text, format });
        if (label) {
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
    const last = batch.current;
    if (last) {
      const prev = current.current.marks.filter(
        (m): m is Ink => m.type === "ink" && m.group === last.id,
      );
      if (prev.length) {
        const b = bounds(
            prev.map((s) => projectInk(s, rect.width, rect.height)),
          ),
          dy =
            (Math.max(0, b.top - p[1], p[1] - b.bottom) * rect.height) / 1000,
          dx = (Math.max(0, b.left - p[0], p[0] - b.right) * rect.width) / 1000;
        const height = ((b.bottom - b.top) * rect.height) / 1000;
        if (
          dy >
            (tool === "math"
              ? Math.max(64, height * 1.6)
              : Math.max(26, height * 0.78)) ||
          dx > Math.max(52, height * 1.5) ||
          prev.length >= 72
        )
          launch(last);
      }
    }
    if (!batch.current)
      batch.current = { id: crypto.randomUUID(), tool, color: prefs.color };
    return batch.current;
  }
  function down(e: ReactPointer<SVGSVGElement>) {
    if (e.button !== 0 || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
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
    if (e.pointerType === "pen") lastStylus.current = performance.now();
    if (
      e.pointerType === "touch" &&
      performance.now() - lastStylus.current < 850
    )
      return;
    if (e.pointerType === "touch" && (e.width > 36 || e.height > 36)) return;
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
    const ink: Ink = {
      type: "ink",
      id: crypto.randomUUID(),
      color: prefs.color,
      sheetRatio: rect.height / rect.width,
      width: prefs.width,
      sensitivity: prefs.sensitivity,
      points: [p],
      ...(g ? { group: g.id } : {}),
    };
    contact.current = {
      pointer: e.pointerId,
      pointerType: e.pointerType,
      ink,
      rect,
      tool,
      batch: g,
    };
    setActive({ ...ink });
  }
  function move(e: ReactPointer<SVGSVGElement>) {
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
    save({ ...b, marks: [...b.marks, c.ink] });
    if (c.batch && !cancelled) {
      setStatus("waiting");
      const g = c.batch;
      timer.current = setTimeout(
        () => {
          timer.current = null;
          launch(g);
        },
        g.tool === "math" ? 1600 : 1100,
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
        y: 100,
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
        canUndo={!!undo.current.length}
        canRedo={!!redo.current.length}
        undo={() => history(true)}
        redo={() => history(false)}
        insert={insert}
      />
      <div className="note-scroll">
        <div
          className={
            "note-surface " + kind + (pen ? " mode-write" : " mode-type")
          }
          style={
            extent
              ? {
                  minHeight:
                    "max(var(--note-min-height, 540px), " +
                    Math.ceil(extent * size.w + 36) +
                    "px)",
                }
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
              m.type === "ink" && !hidden.has(m.id) ? (
                <StrokeShape key={m.id} stroke={m} w={size.w} h={size.h} />
              ) : null,
            )}
            {active && <StrokeShape stroke={active} w={size.w} h={size.h} />}
          </svg>
          {body.marks.map(
            (m) =>
              m.type === "label" && (
                <button
                  key={m.id}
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
                    left: Math.min(96, m.x / 10) + "%",
                    top: m.sheetRatio
                      ? (m.y * size.w * m.sheetRatio) / 1000
                      : Math.min(97, m.y / 10) + "%",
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
