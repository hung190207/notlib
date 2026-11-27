"use client";
import { useMemo, useRef, useState, type RefObject } from "react";
import { canonicalNotebookText, notebookRuns } from "@/lib/notebook-math";
import { useLanguage } from "./language";
import { Formula } from "./formula";

export type Selection = { start: number; end: number };
export default function NotebookText({
  text,
  keyboard,
  onChange,
  selection,
}: {
  text: string;
  keyboard: boolean;
  onChange: (s: string) => void;
  selection: RefObject<Selection>;
}) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false),
    [line, setLine] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const runs = useMemo(() => notebookRuns(text), [text]);
  const current = useMemo(
    () =>
      notebookRuns(line)
        .filter((r) => r.math)
        .at(-1),
    [line],
  );
  const composing = keyboard && (editing || !runs.some((r) => r.math));
  function remember(e: HTMLTextAreaElement) {
    selection.current = { start: e.selectionStart, end: e.selectionEnd };
    const left =
      e.value.lastIndexOf("\n", Math.max(0, e.selectionStart - 1)) + 1;
    const right = e.value.indexOf("\n", e.selectionStart);
    setLine(e.value.slice(left, right < 0 ? undefined : right).slice(0, 2000));
  }
  return (
    <>
      {composing ? (
        <textarea
          className="notebook-text"
          ref={field}
          aria-label={t("Nội dung sổ tay", "Notebook text")}
          placeholder={t("Viết ghi chú ở đây…", "Write your notes here…")}
          maxLength={160000}
          value={text}
          onFocus={(e) => {
            setEditing(true);
            remember(e.currentTarget);
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            remember(field);
            const normalized = canonicalNotebookText(field.value);
            if (normalized !== field.value && normalized.length <= 160000) {
              // Store editable LaTeX for recognized Unicode without disturbing an active IME composition.
              const boundary = (at: number) =>
                Math.min(
                  normalized.length,
                  canonicalNotebookText(field.value.slice(0, at)).length,
                );
              selection.current = {
                start: boundary(field.selectionStart),
                end: boundary(field.selectionEnd),
              };
              onChange(normalized);
            }
            setEditing(false);
          }}
          onSelect={(e) => remember(e.currentTarget)}
          onChange={(e) => {
            remember(e.currentTarget);
            onChange(e.target.value);
          }}
        />
      ) : (
        <div
          className="notebook-text notebook-rendered"
          role={keyboard ? "button" : undefined}
          tabIndex={keyboard ? 0 : undefined}
          aria-label={
            keyboard
              ? t("Sửa nội dung sổ tay", "Edit notebook text")
              : t("Nội dung sổ tay", "Notebook text")
          }
          onClick={() => {
            if (keyboard) edit();
          }}
          onKeyDown={(e) => {
            if (keyboard && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              edit();
            }
          }}
        >
          {runs.map((r, i) =>
            r.math ? (
              <Formula key={i} source={r.text} display={r.display} />
            ) : (
              <span key={i}>{r.text}</span>
            ),
          )}
        </div>
      )}
      {editing && keyboard && current && (
        <div
          className="live-equation"
          aria-label={t("Xem trước LaTeX", "LaTeX preview")}
        >
          <span>LaTeX</span>
          <Formula source={current.text} />
        </div>
      )}
    </>
  );
  function edit() {
    setEditing(true);
    requestAnimationFrame(() => {
      if (!field.current) return;
      const { start, end } = selection.current;
      field.current.focus();
      field.current.setSelectionRange(start, end);
    });
  }
}
