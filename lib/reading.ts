import { script } from "./client-api";
import { fileLimit, type Format } from "./types";
export type Block = {
  kind: "p" | "h" | "quote" | "li" | "img";
  value: string;
  alt?: string;
};
export type Leaf = { name: string; blocks: Block[]; section?: number };
type RenderTask = { promise: Promise<void>; cancel(): void };
export type PDFPage = {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: Record<string, unknown>): RenderTask;
  getTextContent(): Promise<{ items: { str?: string }[] }>;
};
type PDF = {
  numPages: number;
  getPage(n: number): Promise<PDFPage>;
  getMetadata(): Promise<{ info?: { Title?: string; Author?: string } }>;
  destroy(): Promise<void>;
};
type PDFLib = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(o: Record<string, unknown>): { promise: Promise<PDF> };
};
type ZipMember = {
  _data?: { uncompressedSize: number };
  async(m: "string"): Promise<string>;
  async(m: "blob"): Promise<Blob>;
};
type Zip = {
  files: Record<string, ZipMember>;
  file(n: string): ZipMember | null;
};
declare global {
  interface Window {
    pdfjsLib?: PDFLib;
    JSZip?: { loadAsync(b: ArrayBuffer): Promise<Zip> };
  }
}
export type ReadingFile = {
  title: string;
  author: string;
  format: Format;
  count: number;
  leaves: Leaf[];
  pdf?: PDF;
  close(): void;
};
const sampleText = [
  [
    "Con đường dưới tán thông",
    "Sáng hôm ấy, tôi rẽ khỏi con đường lát đá ở đúng chỗ một chiếc lá thông mắc ngang sợi tơ nhện. Nắng còn ở trên cao. Dưới chân, nền đất giữ nguyên cái lạnh của đêm, và từng bước đi đều có tiếng khẽ như tiếng lật một trang sách cũ.",
    "Từ ngoài đồi nhìn vào, rừng chỉ là một màu xanh. Phải đứng thật gần mới thấy mỗi chiếc lá giữ một sắc độ riêng. Lá non đón sáng ở đầu cành. Lá già nằm sâu hơn, mang màu của những ngày mưa đã qua.",
    "Tôi ngồi xuống bên một gốc cây đổ. Trên mặt cắt của thân cây, những vòng gỗ xếp sát nhau. Có vòng rộng bằng đầu ngón tay, có vòng chỉ như một nét bút chì. Cả một quãng đời nằm gọn trong lòng bàn tay đang đặt lên thớ gỗ.",
    "Trong sổ, tôi chỉ viết một dòng: Có những điều ta chỉ bắt đầu nhìn thấy khi chịu đi chậm lại.",
  ],
  [
    "Khoảng sáng trên đồi",
    "Đến trưa, lối mòn đưa tôi ra một khoảng đồi trống. Gió chạy qua cỏ trước khi chạm vào vai áo. Từ đó nhìn xuống, ngọn những cây thông thấp hơn đường chân trời một chút, như thể khu rừng vừa lùi lại để nhường chỗ cho bầu trời.",
    "Tôi thử vẽ đường cong của quả đồi vào sổ. Nét đầu tiên quá dốc. Nét thứ hai lại phẳng. Đến nét thứ ba, tôi chợt thấy điều cần ghi là khoảng cách giữa hai ngọn cây, nơi một mảng mây sáng đang trôi.",
    "Trên mép giấy còn một vệt nhựa thông rất nhỏ. Gập sổ lại rồi, mùi hương vẫn theo tôi suốt quãng đường về.",
  ],
  [
    "Điều còn lại trên giấy",
    "Chiều xuống, những trang sổ đã cong nhẹ ở góc vì hơi ẩm. Tôi mở lại trang đầu và nhận ra con đường trên giấy khác hẳn con đường lúc sáng. Vài chi tiết bỗng rõ ràng, những chi tiết khác tan đi như hơi nước.",
    "Tôi để trống một nửa trang cuối. Chuyến đi sau sẽ có tiếng chim khác, một chiếc bóng khác, hay chỉ là chính cái cây này trong một ngày không nắng. Khoảng giấy trắng cũng là một cách hẹn quay lại.",
  ],
];
const sampleEnglish = [
  [
    "The path beneath the pines",
    "That morning I turned off the stone path where a pine needle had caught in a strand of spider silk. The sunlight was still high above me. The ground held the cold of the night, and each step made the soft sound of a page turning.",
    "From the hillside the forest looked like a single shade of green. Up close, every needle held a different colour. New growth caught the light at the tips. The older needles grew deeper in the branches, darkened by all the rainy days they had known.",
    "I sat beside a fallen tree. Its rings lay close together. Some were as wide as my fingertip, others as fine as a pencil line. A whole lifetime lay beneath my palm.",
    "In my notebook I wrote one line: Some things first come into view when we slow down.",
  ],
  [
    "A clearing on the hill",
    "At noon the trail opened onto a bare hillside. The wind moved through the grass before it reached my shoulder. From there the tops of the pines dipped just below the horizon, as though the forest had stepped back to make room for the sky.",
    "I tried to draw the curve of the hill. The first line was too steep. The second was too flat. By the third I realised I wanted to draw the gap between two treetops, where a bright cloud was drifting past.",
    "A small fleck of pine resin clung to the edge of the page. Even after I closed my notebook, its scent followed me home.",
  ],
  [
    "What the page keeps",
    "By evening, damp air had curled the corners of the pages. When I opened the notebook again, the path on the paper looked different from the one I had walked. A few details stood out. Others had dissolved like mist.",
    "I left the lower half of the last page empty. Next time there might be a different bird, a different shadow, or the same old tree on a quiet day. A blank space can be a promise to return.",
  ],
];
function edition(title: string, chapters: string[][]): ReadingFile {
  return {
    title,
    author: "Notlib",
    format: "txt",
    count: chapters.length,
    leaves: chapters.map(([name, ...ps]) => ({
      name,
      blocks: ps.map((value) => ({ kind: "p", value })),
    })),
    close() {},
  };
}
const editions = {
  vi: edition("Giữa những tán rừng", sampleText),
  en: edition("Beneath the Canopy", sampleEnglish),
};
export const sampleFor = (lang: "vi" | "en") => editions[lang];
export function sampleBlob(lang: "vi" | "en") {
  const source = lang === "en" ? sampleEnglish : sampleText;
  return new File(
    [source.map((chapter) => chapter.join("\n\n")).join("\f")],
    editions[lang].title + ".txt",
    { type: "text/plain" },
  );
}
function paginate(name: string, blocks: Block[]): Leaf[] {
  const pages: Leaf[] = [];
  let current: Block[] = [],
    length = 0;
  for (const block of blocks) {
    const extra = block.kind === "img" ? 500 : block.value.length;
    if (current.length && extra + length > 2900) {
      pages.push({ name, blocks: current });
      current = [];
      length = 0;
    }
    current.push(block);
    length += extra;
  }
  if (current.length) pages.push({ name, blocks: current });
  return pages;
}
function plain(text: string, title: string): ReadingFile {
  const chunks = text.replace(/\r\n?/g, "\n").split("\f");
  const leaves = chunks.flatMap((chunk, i) => {
    const paras = chunk
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean),
      generated =
        chunks.length > 1 && !(paras.length > 1 && paras[0].length < 130),
      heading =
        chunks.length > 1 && paras.length > 1 && paras[0].length < 130
          ? paras.shift()!
          : chunks.length > 1
            ? "Phần " + (i + 1)
            : title,
      blocks: Block[] = [];
    for (let para of paras) {
      while (para.length > 3000) {
        let at = para.lastIndexOf(" ", 2450);
        if (at < 1200) at = 2450;
        blocks.push({ kind: "p", value: para.slice(0, at) });
        para = para.slice(at).trimStart();
      }
      if (para) blocks.push({ kind: "p", value: para });
    }
    const pages = paginate(heading, blocks);
    if (generated)
      pages.forEach((p) => {
        p.section = i + 1;
      });
    return pages;
  });
  if (!leaves.length) throw Error("Tệp văn bản đang trống.");
  return {
    title,
    author: "",
    format: "txt",
    count: leaves.length,
    leaves,
    close() {},
  };
}
const els = (el: Document | Element, name: string) =>
  Array.from(el.getElementsByTagNameNS("*", name));
function pathFrom(base: string, href: string) {
  if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return "";
  const u = new URL(href, new URL(base, "https://book.invalid/"));
  return u.origin === "https://book.invalid"
    ? decodeURIComponent(u.pathname.slice(1))
    : "";
}
function xml(s: string) {
  const d = new DOMParser().parseFromString(s, "application/xml");
  if (d.querySelector("parsererror"))
    throw Error("Cấu trúc EPUB không hợp lệ.");
  return d;
}
async function epub(data: ArrayBuffer, fallback: string): Promise<ReadingFile> {
  await script("/vendor/zip/jszip.min.js");
  const zip = await window.JSZip!.loadAsync(data);
  const entries = Object.values(zip.files);
  if (
    entries.length > 12000 ||
    entries.reduce((n, e) => n + (e._data?.uncompressedSize ?? 0), 0) >
      110 * 1024 * 1024
  )
    throw Error("EPUB quá lớn sau khi giải nén.");
  const entry = (p: string, limit = 6 * 1024 * 1024) => {
    const f = zip.file(p);
    return f && (f._data?.uncompressedSize ?? 0) <= limit ? f : null;
  };
  const meta = entry("META-INF/container.xml");
  if (!meta) throw Error("Không tìm thấy mục lục EPUB.");
  const op =
      els(xml(await meta.async("string")), "rootfile")[0]?.getAttribute(
        "full-path",
      ) || "",
    opf = entry(op);
  if (!opf) throw Error("Không tìm thấy thông tin EPUB.");
  const pkg = xml(await opf.async("string")),
    manifest = new Map(
      els(pkg, "item").map((e) => [
        e.getAttribute("id"),
        e.getAttribute("href") || "",
      ]),
    );
  const title = els(pkg, "title")[0]?.textContent?.trim() || fallback,
    author = els(pkg, "creator")[0]?.textContent?.trim() || "",
    leaves: Leaf[] = [],
    urls = new Map<string, string>();
  const close = () => urls.forEach(URL.revokeObjectURL);
  try {
    for (const ref of els(pkg, "itemref")) {
      if (ref.getAttribute("linear") === "no") continue;
      const href = manifest.get(ref.getAttribute("idref"));
      if (!href) continue;
      const path = pathFrom(op, href),
        c = entry(path);
      if (!c) continue;
      const source = await c.async("string");
      let doc = new DOMParser().parseFromString(
        source,
        "application/xhtml+xml",
      );
      if (doc.querySelector("parsererror"))
        doc = new DOMParser().parseFromString(source, "text/html");
      const body = els(doc, "body")[0] || doc.documentElement,
        heading =
          body.querySelector("h1,h2,h3")?.textContent?.trim() ||
          els(doc, "title")[0]?.textContent?.trim() ||
          "Phần " + (leaves.length + 1),
        blocks: Block[] = [];
      async function image(el: Element) {
        const src =
            el.getAttribute("src") ||
            el.getAttribute("href") ||
            el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ||
            "",
          p = pathFrom(path, src),
          ext = p.split(".").pop()?.toLowerCase();
        if (
          !ext ||
          !["png", "jpg", "jpeg", "gif", "webp", "avif"].includes(ext)
        )
          return;
        const im = entry(p, 4 * 1024 * 1024);
        if (!im) return;
        let url = urls.get(p);
        if (!url) {
          const b = await im.async("blob");
          url = URL.createObjectURL(
            b.slice(0, b.size, "image/" + (ext === "jpg" ? "jpeg" : ext)),
          );
          urls.set(p, url);
        }
        blocks.push({
          kind: "img",
          value: url,
          alt: el.getAttribute("alt") || "",
        });
      }
      const skip = new Set([
        "script",
        "style",
        "link",
        "audio",
        "video",
        "iframe",
        "object",
        "form",
        "noscript",
        "head",
      ]);
      async function walk(el: Element) {
        const t = el.localName.toLowerCase();
        if (skip.has(t) || el.hasAttribute("hidden")) return;
        if (t === "img" || t === "image") {
          await image(el);
          return;
        }
        if (t === "svg") {
          for (const im of els(el, "image")) await image(im);
          return;
        }
        if (/^(h[1-6]|p|li|blockquote|pre|tr|figcaption)$/.test(t)) {
          const kind: Block["kind"] =
            t === "li"
              ? "li"
              : t === "blockquote"
                ? "quote"
                : t.startsWith("h")
                  ? "h"
                  : "p";
          let buf = "";
          const push = () => {
            const value = buf.replace(/\s+/g, " ").trim();
            if (value) blocks.push({ kind, value });
            buf = "";
          };
          async function inline(n: Node) {
            if (n.nodeType === 3) {
              buf += n.textContent || "";
              return;
            }
            if (n.nodeType !== 1) return;
            const child = n as Element,
              k = child.localName.toLowerCase();
            if (skip.has(k)) return;
            if (["svg", "img", "image"].includes(k)) {
              push();
              await walk(child);
            } else if (k === "br") buf += " ";
            else {
              for (const sub of Array.from(n.childNodes)) await inline(sub);
              if (k === "td" || k === "th") buf += " ";
            }
          }
          for (const n of Array.from(el.childNodes)) await inline(n);
          push();
          return;
        }
        for (const n of Array.from(el.childNodes)) {
          if (n.nodeType === 1) await walk(n as Element);
          else if (n.nodeType === 3 && n.textContent?.trim())
            blocks.push({ kind: "p", value: n.textContent.trim() });
        }
      }
      await walk(body);
      if (
        blocks.length > 1 &&
        blocks[0].kind === "h" &&
        blocks[0].value === heading
      )
        blocks.shift();
      const pages = paginate(heading.slice(0, 240), blocks);
      if (
        !body.querySelector("h1,h2,h3")?.textContent?.trim() &&
        !els(doc, "title")[0]?.textContent?.trim()
      )
        pages.forEach((p) => {
          p.section = leaves.length + 1;
        });
      leaves.push(...pages);
    }
    if (!leaves.length)
      throw Error("Không thể đọc nội dung EPUB. Chọn bản EPUB không có DRM.");
    return {
      title,
      author,
      format: "epub",
      count: leaves.length,
      leaves,
      close,
    };
  } catch (e) {
    close();
    throw e;
  }
}
export async function openFile(
  file: Blob,
  format: Format,
  filename: string,
): Promise<ReadingFile> {
  if (!file.size || file.size > fileLimit)
    throw Error("Chọn tệp có dung lượng từ 1 byte đến 25 MB.");
  if (format === "txt") return plain(await file.text(), filename);
  const data = await file.arrayBuffer();
  if (format === "epub") return epub(data, filename);
  // The public PDF module is a browser asset. Loading it as a module script also works in Vite previews.
  await script("/vendor/pdf/pdf.min.mjs", "module");
  const pdfjs = window.pdfjsLib;
  if (!pdfjs)
    throw Error("Bộ đọc PDF không khởi động được. Hãy tải lại trang.");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf/pdf.worker.min.mjs";
  let pdf: PDF;
  try {
    pdf = await pdfjs.getDocument({
      data: new Uint8Array(data),
      isEvalSupported: false,
      cMapUrl: "/vendor/pdf/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/vendor/pdf/standard_fonts/",
      wasmUrl: "/vendor/pdf/wasm/",
      iccUrl: "/vendor/pdf/iccs/",
      useSystemFonts: true,
    }).promise;
  } catch (e) {
    if ((e as Error).name === "PasswordException")
      throw Error("PDF có mật khẩu. Hãy nhập bản PDF đã mở khóa.");
    throw Error("Không thể mở PDF này. Hãy kiểm tra lại tệp.");
  }
  const m = await pdf.getMetadata().catch(() => ({ info: undefined }));
  return {
    title: m.info?.Title || filename,
    author: m.info?.Author || "",
    format: "pdf",
    count: pdf.numPages,
    leaves: [],
    pdf,
    close() {
      void pdf.destroy();
    },
  };
}
