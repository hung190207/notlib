"use client";
import { useLanguage } from "./language";
import { useEffect, useRef, useState } from "react";
import type { ReadingFile, PDFPage } from "@/lib/reading";
import { errorText } from "@/lib/client-api";
export default function PdfCanvas({
  doc,
  page,
  zoom,
}: {
  doc: ReadingFile;
  page: number;
  zoom: number;
}) {
  const { t } = useLanguage();
  const host = useRef<HTMLDivElement>(null),
    target = useRef<HTMLCanvasElement>(null),
    [size, setSize] = useState(0),
    [error, setError] = useState(""),
    [accessible, setAccessible] = useState("");
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(el.clientWidth));
    ro.observe(el);
    setSize(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const pdf = doc.pdf,
      canvas = target.current;
    if (!pdf || !size || !canvas) return;
    let alive = true,
      task: ReturnType<PDFPage["render"]> | undefined;
    setError("");
    setAccessible("");
    async function paint() {
      try {
        const p = await pdf!.getPage(page + 1);
        if (!alive) return;
        const natural = p.getViewport({ scale: 1 }),
          w = size * (1 + zoom * 0.15),
          h = (w * natural.height) / natural.width,
          ratio = Math.min(2, window.devicePixelRatio || 1, 3200 / w, 4800 / h),
          vp = p.getViewport({ scale: (w * ratio) / natural.width });
        const next = document.createElement("canvas");
        next.width = Math.ceil(vp.width);
        next.height = Math.ceil(vp.height);
        task = p.render({
          canvas: next,
          canvasContext: next.getContext("2d"),
          viewport: vp,
          background: "white",
        });
        await task.promise;
        if (!alive) return;
        canvas!.width = next.width;
        canvas!.height = next.height;
        canvas!.style.width = w + "px";
        canvas!.style.height = h + "px";
        canvas!.getContext("2d")?.drawImage(next, 0, 0);
        next.width = next.height = 0;
        const text = await p.getTextContent();
        if (alive) setAccessible(text.items.map((v) => v.str || "").join(" "));
      } catch (e) {
        if (alive) setError(errorText(e));
      }
    }
    void paint();
    return () => {
      alive = false;
      task?.cancel();
    };
  }, [doc, page, zoom, size]);
  return (
    <div className="pdf-frame" ref={host}>
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
      <canvas ref={target} aria-label={t("PDF, trang") + " " + (page + 1)} />
      {accessible && <p className="sr-only">{accessible}</p>}
    </div>
  );
}
