"use client";
import { memo, useEffect, useRef } from "react";
import { script } from "@/lib/client-api";
declare global {
  interface Window {
    katex?: {
      render(
        source: string,
        target: HTMLElement,
        options: Record<string, unknown>,
      ): void;
    };
  }
}
export const Formula = memo(function Formula({
  source,
  display = false,
}: {
  source: string;
  display?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!el) return;
    el.textContent = source;
    void script("/vendor/math/katex.min.js")
      .then(() => {
        if (!live || !window.katex) return;
        try {
          window.katex.render(source, el, {
            displayMode: display,
            output: "mathml",
            trust: false,
            throwOnError: true,
            strict: "ignore",
            maxSize: 20,
            maxExpand: 300,
          });
          el.removeAttribute("data-invalid");
        } catch {
          el.textContent = source;
          el.setAttribute("data-invalid", "true");
        }
      })
      .catch(() => {
        if (live) el.textContent = source;
      });
    return () => {
      live = false;
    };
  }, [source, display]);
  return (
    <span
      className={display ? "math-view math-block" : "math-view"}
      title={source}
      ref={host}
    />
  );
});
