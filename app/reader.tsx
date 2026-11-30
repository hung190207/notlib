"use client";
import { useLanguage, LanguageSwitch } from "./language";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  BookOpen,
  LibraryBig,
  Sun,
  Eclipse,
  PanelRightOpen,
  PanelRightClose,
  NotebookPen,
  Grid2X2,
  Feather,
  List,
  Minus,
  Plus,
  FilePlus2,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  CloudCheck,
  CloudUpload,
  LoaderCircle,
} from "lucide-react";
import { type Block, type ReadingFile } from "@/lib/reading";
import { type Book, type Paper, type NoteKind } from "@/lib/types";
import { NoteStore } from "@/lib/note-store";
import { api, jsonOptions } from "@/lib/client-api";
import { Brand, Modal } from "./parts";
import PdfCanvas from "./pdf-canvas";
import Sketch from "./sketch";
function BookBlock({ b }: { b: Block }) {
  if (b.kind === "img")
    return <img className="book-image" src={b.value} alt={b.alt || ""} />;
  if (b.kind === "h") return <h3>{b.value}</h3>;
  if (b.kind === "quote") return <blockquote>{b.value}</blockquote>;
  return (
    <p>
      {b.kind === "li" ? "• " : ""}
      {b.value}
    </p>
  );
}
export default function Reader({
  book,
  doc,
  close,
}: {
  book: Book | null;
  doc: ReadingFile;
  close: () => void;
}) {
  const { t } = useLanguage();
  const [page, setPage] = useState(
      Math.min(doc.count - 1, book?.position ?? 0),
    ),
    [paper, setPaper] = useState<Paper>(book?.paper || "warm"),
    [kind, setKind] = useState<NoteKind>("notebook"),
    [notes, setNotes] = useState(true),
    [mobile, setMobile] = useState("book"),
    [zoom, setZoom] = useState(0),
    [split, setSplit] = useState(50),
    [toc, setToc] = useState(false),
    [goto, setGoto] = useState(String(page + 1)),
    [issue, setIssue] = useState(""),
    [leaving, setLeaving] = useState(false);
  const [selectedSheets, setSelectedSheets] = useState<Record<number, string>>(
    {},
  );
  const store = useMemo(() => new NoteStore(book?.id || null), [book?.id]),
    rootKey = page + "/" + kind,
    root = store.get(rootKey),
    papers = root.body.sheets ?? [],
    selectedSheet =
      kind === "notebook" && papers.includes(selectedSheets[page])
        ? selectedSheets[page]
        : "",
    paperIndex = selectedSheet ? papers.indexOf(selectedSheet) + 1 : 0,
    key = selectedSheet ? rootKey + "-" + selectedSheet : rootKey,
    n = store.get(key);
  const [, notify] = useReducer((v) => v + 1, 0),
    spread = useRef<HTMLDivElement>(null),
    scroller = useRef<HTMLDivElement>(null);
  const latest = useRef({ position: page, paper }),
    last = useRef(""),
    saving = useRef<Promise<boolean> | null>(null);
  latest.current = { position: page, paper };
  async function savePosition(): Promise<boolean> {
    if (!book) return true;
    if (saving.current) {
      if (!(await saving.current)) return false;
      return savePosition();
    }
    const value = JSON.stringify(latest.current);
    if (value === last.current) return true;
    saving.current = api("books/" + book.id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: value,
    })
      .then(() => {
        last.current = value;
        return true;
      })
      .catch(() => {
        setIssue("Chưa lưu được vị trí đọc. Kiểm tra kết nối rồi thử lại.");
        return false;
      })
      .finally(() => {
        saving.current = null;
      });
    return saving.current;
  }
  useEffect(() => store.subscribe(notify), [store]);
  useEffect(() => {
    void store.load(rootKey);
    if (key !== rootKey) void store.load(key);
  }, [store, rootKey, key]);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
    setGoto(String(page + 1));
  }, [page]);
  useEffect(() => {
    const t = setTimeout(() => void savePosition(), 220);
    return () => clearTimeout(t);
  }, [page, paper]);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (store.dirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const hide = () => {
      if (document.visibilityState === "hidden") {
        void store.flushAll();
        void savePosition();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [store]);
  function selectPaper(id: string) {
    setSelectedSheets((previous) => ({ ...previous, [page]: id }));
  }
  function go(n: number) {
    if (Number.isFinite(n))
      setPage(Math.max(0, Math.min(doc.count - 1, Math.floor(n))));
  }
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        toc ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        el?.closest("input,textarea,button,select,dialog,[role=separator]")
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        go(page + (e.key === "ArrowRight" ? 1 : -1));
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [page, toc]);
  async function leave() {
    if (leaving) return;
    setLeaving(true);
    const [a, b] = await Promise.all([store.flushAll(), savePosition()]);
    if (a && b) {
      close();
      return;
    }
    setLeaving(false);
    setIssue(
      "Có thay đổi chưa lưu. Kiểm tra kết nối hoặc chọn phiên bản ghi chú trước khi rời bàn đọc.",
    );
  }
  function resize(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !spread.current)
      return;
    const r = spread.current.getBoundingClientRect();
    setSplit(
      Math.min(70, Math.max(30, ((e.clientX - r.left) * 100) / r.width)),
    );
  }
  const title = book?.title || doc.title,
    leaf = doc.leaves[page];
  return (
    <div className="reader-app">
      <header className="reader-head">
        <Brand click={leave} />
        <i className="brand-rule" />
        <button
          className="quiet back-library"
          onClick={leave}
          disabled={leaving}
        >
          <LibraryBig />
          {book ? t("Thư viện") : t("Trang chính")}
        </button>
        <div className="reader-head-right">
          <LanguageSwitch />
          <div className="paper-control" aria-label={t("Chế độ màu đọc sách")}>
            <button
              aria-pressed={paper === "warm"}
              onClick={() => setPaper("warm")}
            >
              <Sun />
              {t("Giấy ấm")}
            </button>
            <button
              aria-pressed={paper === "ink"}
              onClick={() => setPaper("ink")}
            >
              <Eclipse />
              E-ink
            </button>
          </div>
          <button
            className="outline toggle-notes"
            aria-pressed={notes}
            onClick={() => setNotes(!notes)}
          >
            {notes ? <PanelRightClose /> : <PanelRightOpen />}
            {t("Ghi chú")}
          </button>
        </div>
      </header>
      <nav className="mobile-tabs">
        <button
          aria-pressed={mobile === "book"}
          onClick={() => setMobile("book")}
        >
          <BookOpen />
          {t("Sách")}
        </button>
        <button
          aria-pressed={mobile === "notes"}
          onClick={() => {
            setNotes(true);
            setMobile("notes");
          }}
        >
          <NotebookPen />
          {t("Ghi chú")}
        </button>
      </nav>
      {issue && (
        <div className="reader-issue error" role="alert">
          {t(issue)}{" "}
          <button
            className="text-link"
            onClick={async () => {
              const [a, b] = await Promise.all([
                store.flushAll(),
                savePosition(),
              ]);
              if (a && b) setIssue("");
            }}
          >
            {t("Thử lưu lại")}
          </button>
        </div>
      )}
      <div
        ref={spread}
        className={
          "spread " + (notes ? "with-notes " : "single ") + "mobile-" + mobile
        }
        style={{ "--split": split + "%" } as CSSProperties}
      >
        <section
          className={"read-pane paper-" + paper}
          aria-label={t("Trang sách")}
        >
          <div className="pane-bar">
            <div className="pane-title">
              <BookOpen />
              <span title={title}>{title}</span>
            </div>
            <button
              className="mini"
              aria-label={t("Mục lục và đi đến trang")}
              title={t("Mục lục")}
              onClick={() => setToc(true)}
            >
              <List />
            </button>
          </div>
          <div ref={scroller} className="reading-scroll">
            {doc.pdf ? (
              <PdfCanvas doc={doc} page={page} zoom={zoom} />
            ) : (
              <article
                className="book-paper"
                style={
                  { "--text-size": 1.18 + zoom * 0.13 + "rem" } as CSSProperties
                }
              >
                <div className="book-kicker">
                  <Feather />
                  {!book ? t("Ấn bản đọc thử") : doc.format.toUpperCase()}
                </div>
                <h1>
                  {leaf?.section
                    ? t("Phần") + " " + leaf.section
                    : leaf?.name || title}
                </h1>
                <div className="orn-rule" aria-hidden="true">
                  <i />✧<i />
                </div>
                {leaf?.blocks.map((b, i) => <BookBlock b={b} key={i} />)}
              </article>
            )}
          </div>
          <div className="reader-foot">
            <div className="font-controls">
              <button
                className="mini"
                aria-label={t("Thu nhỏ")}
                title={t("Thu nhỏ")}
                disabled={zoom <= -2}
                onClick={() => setZoom((v) => v - 1)}
              >
                <Minus />
              </button>
              <span>Aa</span>
              <button
                className="mini"
                aria-label={t("Phóng to")}
                title={t("Phóng to")}
                disabled={zoom >= 4}
                onClick={() => setZoom((v) => v + 1)}
              >
                <Plus />
              </button>
            </div>
            <div className="pagination">
              <button
                className="mini"
                aria-label={t("Trang trước")}
                disabled={page === 0}
                onClick={() => go(page - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="page-number"
                title={t("Đi đến trang")}
                onClick={() => setToc(true)}
              >
                {page + 1} <span>/ {doc.count}</span>
              </button>
              <button
                className="mini"
                aria-label={t("Trang sau")}
                disabled={page >= doc.count - 1}
                onClick={() => go(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </section>
        {notes && (
          <>
            <div
              className="split-grip"
              role="separator"
              aria-label={t("Chia độ rộng hai khung")}
              aria-orientation="vertical"
              aria-valuemin={30}
              aria-valuemax={70}
              aria-valuenow={Math.round(split)}
              tabIndex={0}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={resize}
              onDoubleClick={() => setSplit(50)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.stopPropagation();
                  e.preventDefault();
                  setSplit((s) =>
                    Math.max(
                      30,
                      Math.min(70, s + (e.key === "ArrowLeft" ? -3 : 3)),
                    ),
                  );
                }
              }}
            >
              <GripVertical />
            </div>
            <section className="notes-pane" aria-label={t("Ghi chú")}>
              <div className="pane-bar note-bar">
                <div className="note-tabs">
                  <button
                    aria-pressed={kind === "notebook"}
                    onClick={() => setKind("notebook")}
                  >
                    <NotebookPen />
                    {t("Sổ tay")}
                  </button>
                  <button
                    aria-pressed={kind === "board"}
                    onClick={() => setKind("board")}
                  >
                    <Grid2X2 />
                    {t("Bảng trắng")}
                  </button>
                </div>
              </div>
              <div className="note-topline">
                <span>
                  {t("Ghi chú · Trang")} {page + 1}
                </span>
                <span>
                  {!book ? (
                    <>
                      <Feather />
                      {t("Phiên đọc thử")}
                    </>
                  ) : n.sending ||
                    n.saved !== n.version ||
                    root.saved !== root.version ? (
                    <>
                      <CloudUpload />
                      {n.issue || n.conflict || root.issue || root.conflict
                        ? t("Chưa lưu")
                        : t("Đang lưu…")}
                    </>
                  ) : n.ready ? (
                    <>
                      <CloudCheck />
                      {t("Đã lưu")}
                    </>
                  ) : null}
                </span>
              </div>
              {kind === "notebook" && root.ready && (
                <nav
                  className="paper-nav"
                  aria-label={t("Trang sổ tay", "Notebook pages")}
                >
                  <button
                    className="mini"
                    disabled={paperIndex === 0}
                    aria-label={t("Trang sổ trước", "Previous notebook page")}
                    onClick={() => selectPaper(papers[paperIndex - 2] ?? "")}
                  >
                    <ChevronLeft />
                  </button>
                  <span aria-live="polite">
                    {t("Trang sổ", "Paper")} {paperIndex + 1} /{" "}
                    {papers.length + 1}
                  </span>
                  <button
                    className="mini"
                    disabled={paperIndex >= papers.length}
                    aria-label={t("Trang sổ sau", "Next notebook page")}
                    onClick={() => selectPaper(papers[paperIndex])}
                  >
                    <ChevronRight />
                  </button>
                  <button
                    className="add-paper"
                    disabled={!!root.conflict}
                    onClick={() => {
                      const id = store.addSheet(rootKey);
                      if (id) selectPaper(id);
                    }}
                  >
                    <FilePlus2 />
                    {t("Thêm trang", "New page")}
                  </button>
                </nav>
              )}
              {[...new Set([rootKey, key])].map((noteKey) => {
                const n = store.get(noteKey);
                return n.issue || n.conflict ? (
                  <div key={noteKey} className="note-error" role="alert">
                    {t(n.issue) || t("Ghi chú có phiên bản mới.")}{" "}
                    {n.conflict ? (
                      <div>
                        <button
                          className="text-link"
                          onClick={() => store.resolve(noteKey, true)}
                        >
                          {t("Giữ bản đang viết")}
                        </button>
                        <button
                          className="text-link"
                          onClick={() => store.resolve(noteKey, false)}
                        >
                          {t("Dùng bản đã lưu")}
                        </button>
                      </div>
                    ) : (
                      <button
                        className="text-link"
                        onClick={() =>
                          n.ready
                            ? void store.flush(noteKey)
                            : void store.load(noteKey)
                        }
                      >
                        {t("Thử lại")}
                      </button>
                    )}
                  </div>
                ) : null;
              })}
              {n.ready ? (
                <Sketch
                  key={key}
                  kind={kind}
                  body={n.body}
                  edit={(b) => store.edit(key, b)}
                />
              ) : (
                !n.issue && (
                  <p className="status">
                    <LoaderCircle className="spin" />
                    {t("Đang tải ghi chú…")}
                  </p>
                )
              )}
            </section>
          </>
        )}
      </div>
      {!book && (
        <div className="demo-strip">
          <Feather />
          <span>
            {t("Đọc thử · Ghi chú trong phiên này chỉ dùng để trải nghiệm.")}
          </span>
          <button onClick={leave}>{t("Đóng bản thử")}</button>
        </div>
      )}
      {toc && (
        <Modal title={t("Mục lục")} close={() => setToc(false)}>
          <form
            className="goto"
            onSubmit={(e) => {
              e.preventDefault();
              const number = Number(goto);
              if (number >= 1 && number <= doc.count) {
                go(number - 1);
                setToc(false);
              }
            }}
          >
            <label htmlFor="goto">{t("Đến trang")}</label>
            <input
              id="goto"
              className="plain-input"
              type="number"
              min={1}
              max={doc.count}
              value={goto}
              onChange={(e) => setGoto(e.target.value)}
              required
            />
            <span>/ {doc.count}</span>
            <button className="outline">{t("Mở")}</button>
          </form>
          <div className="toc-list">
            {doc.leaves.map(
              (l, i) =>
                (!i || l.name !== doc.leaves[i - 1].name) && (
                  <button
                    key={i}
                    onClick={() => {
                      go(i);
                      setToc(false);
                    }}
                  >
                    <span>
                      {l.section ? t("Phần") + " " + l.section : l.name}
                    </span>
                    <i>{i + 1}</i>
                  </button>
                ),
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
