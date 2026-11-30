const symbols: Record<string, string> = {
  α: "alpha",
  β: "beta",
  γ: "gamma",
  δ: "delta",
  ε: "epsilon",
  ζ: "zeta",
  η: "eta",
  θ: "theta",
  ι: "iota",
  κ: "kappa",
  λ: "lambda",
  μ: "mu",
  ν: "nu",
  ξ: "xi",
  π: "pi",
  ρ: "rho",
  σ: "sigma",
  τ: "tau",
  υ: "upsilon",
  φ: "phi",
  χ: "chi",
  ψ: "psi",
  ω: "omega",
  Γ: "Gamma",
  Δ: "Delta",
  Θ: "Theta",
  Λ: "Lambda",
  Ξ: "Xi",
  Π: "Pi",
  Σ: "Sigma",
  Φ: "Phi",
  Ψ: "Psi",
  Ω: "Omega",
  "∑": "sum",
  "∏": "prod",
  "∫": "int",
  "∮": "oint",
  "∬": "iint",
  "∞": "infty",
  "∂": "partial",
  "∇": "nabla",
  "√": "sqrt",
  "≤": "leq",
  "≥": "geq",
  "≠": "neq",
  "≈": "approx",
  "≡": "equiv",
  "±": "pm",
  "∓": "mp",
  "×": "times",
  "÷": "div",
  "·": "cdot",
  "→": "to",
  "←": "leftarrow",
  "↔": "leftrightarrow",
  "⇒": "Rightarrow",
  "⇔": "Leftrightarrow",
  "∈": "in",
  "∉": "notin",
  "⊂": "subset",
  "⊆": "subseteq",
  "∪": "cup",
  "∩": "cap",
  "∅": "emptyset",
  "∀": "forall",
  "∃": "exists",
  "∝": "propto",
  "⊥": "perp",
  "∥": "parallel",
  "∠": "angle",
  ℏ: "hbar",
  ℓ: "ell",
  ℝ: "mathbb{R}",
  ℂ: "mathbb{C}",
  ℕ: "mathbb{N}",
  ℤ: "mathbb{Z}",
  ℚ: "mathbb{Q}",
};
const scripts: Record<string, string> = {};
for (const [chars, prefix] of [
  ["⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", "^"],
  ["₀₁₂₃₄₅₆₇₈₉₊₋", "_"],
])
  Array.from(chars).forEach((c, i) => {
    scripts[c] = prefix + "0123456789+-"[i];
  });
export function mathGlyph(c: string) {
  return Object.hasOwn(symbols, c);
}
export function toLatex(input: string) {
  const text = input.trim();
  let output = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    // Leave literal text in explicit LaTeX commands alone.
    if (
      text.startsWith("\\text{", i) ||
      text.startsWith("\\operatorname{", i)
    ) {
      const end = groupEnd(text, text.indexOf("{", i), "{", "}");
      if (end > 0) {
        output += text.slice(i, end);
        i = end - 1;
        continue;
      }
    }
    const op = /^(?:<=>|<->|->|<-|=>|<=|>=|!=|\+\/-)/.exec(
      text.slice(i, i + 3),
    )?.[0];
    if (op) {
      const operators: Record<string, string> = {
        "<=>": "Leftrightarrow",
        "<->": "leftrightarrow",
        "->": "to",
        "<-": "leftarrow",
        "=>": "Rightarrow",
        "<=": "leq",
        ">=": "geq",
        "!=": "neq",
        "+/-": "pm",
      };
      output +=
        "\\" +
        operators[op] +
        (/[A-Za-z]/.test(text[i + op.length] || " ") ? " " : "");
      i += op.length - 1;
      continue;
    }
    if (c === "−") {
      output += "-";
      continue;
    }
    const plainName =
      i === 0 || !/[A-Za-z\\]/.test(text[i - 1])
        ? /^(sqrt|frac|sin|cos|tan|log|ln|exp)\(/.exec(
            text.slice(i, i + 7),
          )?.[1]
        : "";
    if (plainName) {
      const start = i + plainName.length,
        end = groupEnd(text, start, "(", ")");
      if (end > 0) {
        const arg = text.slice(start + 1, end - 1);
        if (plainName === "sqrt") output += "\\sqrt{" + toLatex(arg) + "}";
        else if (plainName === "frac") {
          let depth = 0,
            comma = -1;
          for (let n = 0; n < arg.length; n++) {
            if ("({[".includes(arg[n])) depth++;
            else if (")}]".includes(arg[n])) depth--;
            else if (arg[n] === "," && !depth) {
              comma = n;
              break;
            }
          }
          if (comma < 1 || comma >= arg.length - 1) {
            output += c;
            continue;
          }
          output +=
            "\\frac{" +
            toLatex(arg.slice(0, comma)) +
            "}{" +
            toLatex(arg.slice(comma + 1)) +
            "}";
        } else output += "\\" + plainName + "(" + toLatex(arg) + ")";
        i = end - 1;
        continue;
      }
    }
    if (c === "√") {
      const next = text[i + 1] ?? "";
      if (next === "(") {
        const end = groupEnd(text, i + 1, "(", ")");
        if (end > 0) {
          output += "\\sqrt{" + toLatex(text.slice(i + 2, end - 1)) + "}";
          i = end - 1;
          continue;
        }
      }
      if (next === "{") {
        output += "\\sqrt";
        continue;
      }
      const atom =
        /^\d+(?:\.\d+)?/.exec(text.slice(i + 1))?.[0] ||
        (/^[A-Za-z]$/.test(next) || mathGlyph(next) ? next : "");
      output += "\\sqrt{" + (atom ? toLatex(atom) : "") + "}";
      i += atom.length;
      continue;
    }
    if (mathGlyph(c)) {
      output +=
        "\\" + symbols[c] + (/[A-Za-z]/.test(text[i + 1] || " ") ? " " : "");
      continue;
    }
    if (Object.hasOwn(scripts, c)) {
      const kind = scripts[c][0];
      let digits = scripts[c][1];
      while (scripts[text[i + 1]]?.[0] === kind)
        digits += scripts[text[++i]][1];
      output += kind + "{" + digits + "}";
      continue;
    }
    output += c;
  }
  return output;
}
function escaped(s: string, at: number) {
  let count = 0;
  while (at > 0 && s[--at] === "\\") count++;
  return count % 2 === 1;
}
function groupEnd(s: string, i: number, open: string, close: string) {
  if (s[i] !== open) return -1;
  let depth = 1;
  for (let j = i + 1; j < s.length; j++) {
    if (escaped(s, j)) continue;
    if (s[j] === open) depth++;
    if (s[j] === close && --depth === 0) return j + 1;
    if (j - i > 2000) return -1;
  }
  return -1;
}
const knownCommands = new Set([
  ...Object.values(symbols),
  "frac",
  "dfrac",
  "tfrac",
  "sqrt",
  "vec",
  "hat",
  "bar",
  "dot",
  "ddot",
  "overline",
  "underline",
  "mathrm",
  "mathbf",
  "mathbb",
  "mathcal",
  "sin",
  "cos",
  "tan",
  "log",
  "ln",
  "lim",
  "max",
  "min",
  "left",
  "right",
  "cdots",
  "ldots",
  "times",
  "div",
  "pm",
  "le",
  "ge",
  "ne",
]);
function commandEnd(s: string, at: number) {
  const name = s.slice(at + 1, at + 32).match(/^[a-zA-Z]+/)?.[0];
  if (!name || !knownCommands.has(name)) return -1;
  let end = at + name.length + 1;
  for (;;) {
    let cursor = end;
    while (s[cursor] === " ") cursor++;
    const ch = s[cursor];
    if (ch === "{" || ch === "[") {
      const next = groupEnd(s, cursor, ch, ch === "{" ? "}" : "]");
      if (next < 0) break;
      end = next;
    } else if (ch === "^" || ch === "_") {
      const next =
        s[cursor + 1] === "{"
          ? groupEnd(s, cursor + 1, "{", "}")
          : /[A-Za-z0-9]/.test(s[cursor + 1] || " ")
            ? cursor + 2
            : -1;
      if (next < 0) break;
      end = next;
    } else break;
  }
  return end;
}
export type NoteRun = {
  text: string;
  math?: true;
  display?: boolean;
  original?: string;
};
function looksLikeEquation(line: string) {
  if (
    !line ||
    line.length > 1500 ||
    /[$\n]/.test(line) ||
    /\\[()[\]]/.test(line)
  )
    return false;
  if (
    !/[=^_\\]/.test(line) &&
    !/\b(?:sqrt|frac|sin|cos|tan|log|exp|ln)\(|->|<-|!=/.test(line) &&
    ![...line].some((c) => mathGlyph(c) || Object.hasOwn(scripts, c))
  )
    return false;
  const stripped = line.replace(/\\[A-Za-z]+/g, "").replace(/\\[,;! ]/g, "");
  if (
    ![...stripped].every(
      (c) =>
        /[a-zA-Z0-9\s+\-*/=<>^_{}()[\],.|!:]/.test(c) ||
        mathGlyph(c) ||
        c === "−" ||
        Object.hasOwn(scripts, c),
    )
  )
    return false;
  return !(stripped.match(/[a-zA-Z]{3,}/g) || []).some(
    (w) =>
      ![
        "sin",
        "cos",
        "tan",
        "log",
        "lim",
        "max",
        "min",
        "exp",
        "sqrt",
        "frac",
      ].includes(w),
  );
}
export function notebookRuns(text: string): NoteRun[] {
  const runs: NoteRun[] = [];
  let plain = 0;
  const add = (
    start: number,
    end: number,
    formula: string,
    display = false,
  ) => {
    if (start > plain) runs.push({ text: text.slice(plain, start) });
    runs.push({
      text: toLatex(formula),
      math: true,
      display,
      original: text.slice(start, end),
    });
    plain = end;
  };
  for (let i = 0; i < text.length; ) {
    if (i === 0 || text[i - 1] === "\n") {
      const end = text.indexOf("\n", i),
        stop = end === -1 ? text.length : end;
      if (looksLikeEquation(text.slice(i, stop))) {
        add(i, stop, text.slice(i, stop));
        i = stop;
        continue;
      }
    }
    const ch = text[i];
    if (ch !== "\\" && ch !== "$" && !mathGlyph(ch)) {
      i++;
      continue;
    }
    if (escaped(text, i)) {
      i++;
      continue;
    }
    const open = text.startsWith("$$", i)
      ? "$$"
      : text.startsWith("\\[", i)
        ? "\\["
        : text.startsWith("\\(", i)
          ? "\\("
          : ch === "$"
            ? "$"
            : "";
    if (open) {
      const close = open === "\\[" ? "\\]" : open === "\\(" ? "\\)" : open;
      let at = i + open.length;
      if (open === "$" && (!text[at] || /\s/.test(text[at]))) {
        i++;
        continue;
      }
      let found = false;
      while ((at = text.indexOf(close, at)) !== -1 && at - i <= 3000) {
        if (escaped(text, at)) {
          at += close.length;
          continue;
        }
        if (
          open === "$" &&
          (/\s/.test(text[at - 1]) || text.slice(i + 1, at).includes("\n"))
        )
          break;
        const source = text.slice(i + open.length, at);
        if (source.trim()) {
          add(i, at + close.length, source, open === "$$" || open === "\\[");
          i = at + close.length;
          found = true;
        }
        break;
      }
      if (!found) i += open.length;
    } else if (ch === "\\") {
      const end = commandEnd(text, i);
      if (end > i) {
        add(i, end, text.slice(i, end));
        i = end;
      } else i++;
    } else {
      let end = i + 1;
      // A single Unicode math glyph is intentional even inside a sentence.
      if (ch === "√" && text[end] === "(") {
        const next = groupEnd(text, end, "(", ")");
        if (next > 0) end = next;
      } else if (ch === "√" && /[A-Za-z0-9]/.test(text[end] || " ")) end++;
      add(i, end, text.slice(i, end));
      i = end;
    }
  }
  if (plain < text.length || !runs.length)
    runs.push({ text: text.slice(plain) });
  return runs;
}

export function canonicalNotebookText(text: string) {
  return notebookRuns(text)
    .map((run) => {
      if (!run.math || !run.original) return run.text;
      if (
        ![...run.original].some(
          (c) => mathGlyph(c) || Object.hasOwn(scripts, c) || c === "−",
        )
      )
        return run.original;
      return (
        (run.display ? "\\[" : "\\(") + run.text + (run.display ? "\\]" : "\\)")
      );
    })
    .join("");
}
