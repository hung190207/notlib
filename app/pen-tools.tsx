"use client";
import { useState } from "react";
import {
  Check,
  Eraser,
  Keyboard,
  PenTool as PenIcon,
  SlidersHorizontal,
  Undo2,
  Redo2,
  Sigma,
  Type,
} from "lucide-react";
import { useLanguage } from "./language";
import { Modal } from "./parts";
import type { NoteKind } from "@/lib/types";
import type { PenSettings, PenTool } from "@/lib/pen";
const inks = [
  ["#244c3b", "Xanh rừng", "Forest green"],
  ["#9b4f39", "Đất nung", "Terracotta"],
  ["#303947", "Xanh đen", "Blue black"],
];
export default function PenTools({
  kind,
  prefs,
  change,
  toggleEraser,
  undo,
  redo,
  canUndo,
  canRedo,
  insert,
}: {
  kind: NoteKind;
  prefs: PenSettings;
  toggleEraser: () => void;
  change: (p: Partial<PenSettings>) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  insert: () => void;
}) {
  const { t } = useLanguage(),
    [settings, setSettings] = useState(false);
  const pen = prefs.mode === "pen",
    tool = prefs.tool === "math" && kind === "board" ? "auto" : prefs.tool;
  const tools: [PenTool, string][] = [
    ["auto", t("Tự nhận dạng", "Auto-recognize")],
    ["ink", t("Giữ nét", "Keep ink")],
  ];
  if (kind === "notebook") tools.push(["math", t("Toán", "Math")]);
  const keyboard = t("Bàn phím", "Keyboard"),
    tablet = t("Bảng vẽ", "Pen tablet"),
    options = t("Tùy chỉnh bút", "Pen settings");
  return (
    <>
      <div className="tool-strip mode-strip">
        <div
          className="input-modes"
          role="group"
          aria-label={t("Cách nhập", "Writing mode")}
        >
          <button
            type="button"
            aria-pressed={!pen}
            onClick={() => change({ mode: "keyboard" })}
          >
            <Keyboard />
            {keyboard}
          </button>
          <button
            type="button"
            aria-pressed={pen}
            onClick={() => change({ mode: "pen" })}
          >
            <PenIcon />
            {tablet}
          </button>
        </div>
        <div className="history">
          {!pen && (
            <button
              type="button"
              className="tool-btn insert-note"
              onClick={insert}
              title={
                kind === "notebook"
                  ? t("Chèn công thức LaTeX", "Insert LaTeX formula")
                  : t("Thêm chữ", "Add text")
              }
              aria-label={
                kind === "notebook"
                  ? t("Chèn công thức LaTeX", "Insert LaTeX formula")
                  : t("Thêm chữ", "Add text")
              }
            >
              {kind === "notebook" ? (
                <>
                  <Sigma />
                  <span>LaTeX</span>
                </>
              ) : (
                <Type />
              )}
            </button>
          )}
          <button
            type="button"
            className="tool-btn"
            aria-label={t("Hoàn tác", "Undo")}
            aria-keyshortcuts="Control+Z Meta+Z"
            title={t("Hoàn tác", "Undo") + " (Ctrl+Z)"}
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            type="button"
            className="tool-btn"
            aria-label={t("Làm lại", "Redo")}
            title={t("Làm lại", "Redo") + " (Ctrl+Shift+Z)"}
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 />
          </button>
        </div>
      </div>
      {(pen || kind === "board") && (
        <div className="pen-options">
          {pen && (
            <div
              className="pen-tools"
              role="group"
              aria-label={t("Xử lý nét bút", "Ink recognition")}
            >
              {tools.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === tool}
                  onClick={() => change({ tool: value })}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="eraser-tool"
                aria-pressed={tool === "eraser"}
                aria-keyshortcuts="E"
                title={t(
                  "Tẩy nét (E hoặc chuột phải)",
                  "Stroke eraser (E or right-click)",
                )}
                onClick={toggleEraser}
              >
                <Eraser aria-hidden="true" />
                {t("Tẩy", "Eraser")}
              </button>
            </div>
          )}
          <button
            type="button"
            className="pen-settings"
            title={options}
            onClick={() => setSettings(true)}
            aria-label={options}
          >
            <i style={{ background: prefs.color }} />
            <SlidersHorizontal />
          </button>
        </div>
      )}
      {settings && (
        <Modal title={options} close={() => setSettings(false)}>
          <div className="pen-fields">
            <fieldset>
              <legend>{t("Màu mực", "Ink colour")}</legend>
              <div className="ink-colours">
                {inks.map(([hex, vi, en]) => (
                  <button
                    type="button"
                    aria-pressed={prefs.color === hex}
                    aria-label={t(vi, en)}
                    title={t(vi, en)}
                    style={{ background: hex }}
                    key={hex}
                    onClick={() => change({ color: hex })}
                  >
                    {prefs.color === hex && <Check />}
                  </button>
                ))}
              </div>
            </fieldset>
            {pen && (
              <>
                <label>
                  {t("Cỡ ngòi", "Nib width")} <output>{prefs.width} px</output>
                  <input
                    type="range"
                    aria-label={t("Cỡ ngòi", "Nib width")}
                    min="1"
                    max="12"
                    step="0.5"
                    value={prefs.width}
                    onChange={(e) => change({ width: Number(e.target.value) })}
                  />
                </label>
                <label>
                  {t("Độ nhạy lực nhấn", "Pressure sensitivity")}{" "}
                  <output>{Math.round(prefs.sensitivity * 100)}%</output>
                  <input
                    type="range"
                    aria-label={t("Độ nhạy lực nhấn", "Pressure sensitivity")}
                    min="0"
                    max="100"
                    value={Math.round(prefs.sensitivity * 100)}
                    onChange={(e) =>
                      change({ sensitivity: Number(e.target.value) / 100 })
                    }
                  />
                </label>
                <p className="pen-help">
                  {t(
                    "0% tạo nét đều. Tăng độ nhạy để nét đậm hơn khi nhấn mạnh.",
                    "At 0% the stroke is uniform. Increase sensitivity for a wider stroke when you press harder.",
                  )}
                </p>
              </>
            )}
          </div>
          <div className="dialog-actions">
            <button className="primary" onClick={() => setSettings(false)}>
              {t("Xong", "Done")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
