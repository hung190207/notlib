"use client";
import { useLanguage, LanguageSwitch } from "./language";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  BookOpen,
  Feather,
  CircleHelp,
  ExternalLink,
  UserRound,
  LogOut,
  Plus,
  LibraryBig,
  Search,
  LoaderCircle,
  Upload,
  FolderOpen,
  Trash2,
  BookText,
} from "lucide-react";
import { Brand, Help, Modal } from "./parts";
import Auth from "./auth";
import Reader from "./reader";
import { api, ApiError, errorText } from "@/lib/client-api";
import { fileLimit, type Account, type Book, type Format } from "@/lib/types";
import {
  type ReadingFile,
  openFile,
  sampleFor,
  sampleBlob,
} from "@/lib/reading";
function fileSize(bytes: number, lang: string) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1024 * 1024
      ? (bytes / 1024).toLocaleString(lang, { maximumFractionDigits: 1 }) +
        " KB"
      : (bytes / 1024 / 1024).toLocaleString(lang, {
          maximumFractionDigits: 2,
        }) + " MB";
}
function BookTile({
  b,
  open,
  remove,
}: {
  b: Book;
  open: () => void;
  remove: () => void;
}) {
  const { t } = useLanguage();
  const tone = Array.from(b.title).reduce((s, c) => s + c.charCodeAt(0), 0) % 4;
  return (
    <article className="book-tile">
      <button className="book-open" onClick={open}>
        <div className={"book-mini hue-" + tone}>
          <span>{b.format.toUpperCase()}</span>
          <Feather />
          <strong>{b.title}</strong>
        </div>
        <h3>{b.title}</h3>
        <p>
          {b.author || b.format.toUpperCase()} ·{" "}
          {b.opened
            ? t("Trang") + " " + (b.position + 1) + " / " + b.pages
            : b.pages + " " + t("trang")}
        </p>
      </button>
      <button
        className="icon-btn tile-delete"
        aria-label={t("Xóa") + " " + b.title}
        title={t("Xóa sách")}
        onClick={remove}
      >
        <Trash2 />
      </button>
    </article>
  );
}
export default function Studio() {
  const { t, lang } = useLanguage();
  const [account, setAccount] = useState<Account | null>(null),
    [books, setBooks] = useState<Book[]>([]),
    [opened, setOpened] = useState<{
      book: Book | null;
      doc: ReadingFile;
    } | null>(null),
    [help, setHelp] = useState(false),
    [sessionError, setSessionError] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(""),
    [query, setQuery] = useState(""),
    [drag, setDrag] = useState(false),
    [remove, setRemove] = useState<Book | null>(null);
  const [pending, setPending] = useState<{
      file: File;
      doc: ReadingFile;
      id: string;
    } | null>(null),
    [title, setTitle] = useState(""),
    [author, setAuthor] = useState("");
  const sampleFile = sampleFor(lang);
  const input = useRef<HTMLInputElement>(null),
    lock = useRef(false),
    generation = useRef(0);
  async function refresh() {
    const g = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const { books } = await api<{ books: Book[] }>("books");
      if (generation.current === g) setBooks(books);
    } catch (e) {
      if (generation.current === g) {
        if (e instanceof ApiError && e.status === 401) setAccount(null);
        setError(errorText(e));
      }
    } finally {
      if (generation.current === g) setLoading(false);
    }
  }
  useEffect(() => {
    let live = true;
    api<{ account: Account | null }>("me")
      .then((a) => {
        if (live) setAccount(a.account);
      })
      .catch((e) => {
        if (live) setSessionError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (account) void refresh();
    return () => {
      generation.current++;
    };
  }, [account]);
  function demo() {
    setError("");
    setOpened({ book: null, doc: sampleFile });
  }
  async function logout() {
    if (lock.current) return;
    try {
      await api("auth/logout", { method: "POST" });
      setAccount(null);
      setBooks([]);
      setQuery("");
      setSessionError("");
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function select(f?: File) {
    if (!f || lock.current) return;
    lock.current = true;
    setBusy("Đang đọc tệp…");
    setError("");
    try {
      const format = f.name.split(".").pop()?.toLowerCase() as Format;
      if (!["pdf", "txt", "epub"].includes(format))
        throw Error("Chọn một tệp PDF, EPUB hoặc TXT.");
      if (f.size > fileLimit)
        throw Error("Mỗi sách có dung lượng tối đa 25 MB.");
      const doc = await openFile(f, format, f.name.replace(/\.[^.]+$/, ""));
      setTitle(doc.title.slice(0, 240));
      setAuthor(
        (
          doc.author || (f.name === sampleFile.title + ".txt" ? "Notlib" : "")
        ).slice(0, 180),
      );
      setPending({ file: f, doc, id: crypto.randomUUID() });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
      lock.current = false;
      if (input.current) input.current.value = "";
    }
  }
  function cancel() {
    if (lock.current) return;
    pending?.doc.close();
    setPending(null);
    setError("");
  }
  async function importNow(e: FormEvent) {
    e.preventDefault();
    if (!pending || lock.current) return;
    lock.current = true;
    setBusy("Đang nhập sách…");
    setError("");
    const { file, doc, id } = pending;
    try {
      const q = new URLSearchParams({
          id,
          title: title.trim(),
          author: author.trim(),
          format: doc.format,
          pages: String(doc.count),
        }),
        r = await api<{ book: Book }>("books?" + q, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
      setBooks((v) => [r.book, ...v.filter((b) => b.id !== id)]);
      setQuery("");
      setPending(null);
      setOpened({ doc, book: r.book });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  async function read(book: Book) {
    if (lock.current) return;
    lock.current = true;
    setBusy("Đang mở sách…");
    setError("");
    try {
      const res = await fetch("/api/books/" + book.id + "/file", {
        cache: "no-store",
      });
      if (!res.ok) throw Error("Không thể mở tệp sách. Hãy thử lại.");
      const doc = await openFile(await res.blob(), book.format, book.title);
      setOpened({ book, doc });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  async function deleteBook() {
    if (!remove || lock.current) return;
    lock.current = true;
    setBusy("Đang xóa…");
    setError("");
    try {
      await api("books/" + remove.id, { method: "DELETE" });
      setBooks((arr) => arr.filter((b) => b.id !== remove.id));
      setRemove(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  if (opened)
    return (
      <Reader
        key={opened.book?.id || "sample"}
        book={opened.book}
        doc={opened.book ? opened.doc : sampleFile}
        close={() => {
          opened.doc.close();
          setOpened(null);
          if (account) void refresh();
        }}
      />
    );
  const last = books.find((b) => b.opened > 0),
    filtered = books.filter((b) =>
      (b.title + " " + b.author)
        .toLocaleLowerCase(lang)
        .includes(query.trim().toLocaleLowerCase(lang)),
    );
  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="masthead-in">
          <Brand />
          <i className="brand-rule" />
          <span className="mast-label">{t("Thư viện & ghi chú")}</span>
          <div className="head-actions">
            <LanguageSwitch />
            <button className="quiet help-button" onClick={() => setHelp(true)}>
              <CircleHelp />
              {t("Hướng dẫn")}
            </button>
            {account ? (
              <>
                <span className="account-chip" title={account.email}>
                  <UserRound />
                  {account.email}
                </span>
                <button
                  className="icon-btn"
                  title={t("Đăng xuất")}
                  aria-label={t("Đăng xuất")}
                  onClick={logout}
                >
                  <LogOut />
                </button>
              </>
            ) : (
              <a
                className="parent-link"
                href="https://hung192.dev"
                target="_blank"
                rel="noreferrer"
              >
                hung192.dev <ExternalLink />
              </a>
            )}
          </div>
        </div>
      </header>
      {!account ? (
        <Auth
          sessionError={sessionError}
          demo={demo}
          success={(a) => {
            setSessionError("");
            setAccount(a);
          }}
        />
      ) : (
        <main
          className="library-content"
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes("Files")) setDrag(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node))
              setDrag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (!pending) void select(e.dataTransfer.files[0]);
          }}
        >
          <input
            ref={input}
            type="file"
            accept=".pdf,.epub,.txt"
            hidden
            onChange={(e) => void select(e.target.files?.[0])}
          />
          <div className="library-title">
            <div>
              <div className="kicker">
                <i />
                {t("Phòng đọc cá nhân")}
              </div>
              <h1>
                {t("Thư viện của bạn")}
                <span>.</span>
              </h1>
            </div>
            <button
              className="primary"
              disabled={!!busy}
              onClick={() => input.current?.click()}
            >
              <Plus />
              {t("Nhập sách")}
            </button>
          </div>
          <div className="dash-intro">
            <div className="dash-art">
              <img src="/notlib-forest.webp" alt="" width="1440" height="960" />
            </div>
            <div className="dash-text">
              <div className="kicker">
                <i />
                {last ? t("Đọc tiếp") : t("Sách đọc thử")}
              </div>
              <h2>{last?.title || sampleFile.title}</h2>
              <p>
                {last
                  ? t("Trang") +
                    " " +
                    (last.position + 1) +
                    " " +
                    t("trong") +
                    " " +
                    last.pages
                  : t("Tản văn · 3 chương · Notlib")}
              </p>
              <button
                className="cover-link"
                onClick={() => (last ? void read(last) : demo())}
              >
                <BookOpen />
                {last ? t("Tiếp tục đọc") : t("Mở sách đọc thử")}
              </button>
            </div>
          </div>
          <div className="shelf-head">
            <div>
              <LibraryBig />
              <h2>{t("Kệ sách")}</h2>
              <span className="count">{books.length}</span>
            </div>
            {books.length > 0 && (
              <label className="search">
                <Search />
                <input
                  aria-label={t("Tìm sách")}
                  placeholder={t("Tìm tên sách, tác giả")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
          </div>
          {error && !pending && !remove && (
            <p role="alert" className="error">
              {t(error)}{" "}
              <button className="text-link" onClick={refresh}>
                {t("Tải lại thư viện")}
              </button>
            </p>
          )}
          {busy && !pending && (
            <p className="status">
              <LoaderCircle className="spin" />
              {t(busy)}
            </p>
          )}
          {loading && !books.length ? (
            <p className="status">
              <LoaderCircle className="spin" />
              {t("Đang tải thư viện…")}
            </p>
          ) : !books.length ? (
            <div className={"dropzone" + (drag ? " dragging" : "")}>
              <span className="drop-icon">
                <Upload />
              </span>
              <h3>{t("Nhập cuốn sách đầu tiên")}</h3>
              <p>
                {t(
                  "Kéo tệp vào đây hoặc chọn từ thiết bị. PDF, EPUB, TXT · tối đa 25 MB.",
                )}
              </p>
              <div>
                <button
                  className="outline"
                  onClick={() => input.current?.click()}
                >
                  <FolderOpen />
                  {t("Chọn tệp")}
                </button>
                <button
                  className="text-link"
                  onClick={() => void select(sampleBlob(lang))}
                >
                  {t("Dùng sách mẫu")}
                </button>
              </div>
            </div>
          ) : filtered.length ? (
            <div className="book-grid">
              {filtered.map((b) => (
                <BookTile
                  key={b.id}
                  b={b}
                  open={() => void read(b)}
                  remove={() => {
                    setError("");
                    setRemove(b);
                  }}
                />
              ))}
            </div>
          ) : (
            <p>
              {t("Không tìm thấy sách khớp với", "No books match")} “{query}”.
            </p>
          )}
        </main>
      )}
      <footer className="site-footer">
        <span>
          <Feather />
          Notlib <i /> {t("Phòng đọc số")}
        </span>
        <span>© 2026 Notlib</span>
      </footer>
      {help && <Help close={() => setHelp(false)} />}
      {pending && (
        <Modal title={t("Nhập sách")} close={cancel}>
          <p className="meta">
            <BookText />
            {pending.doc.format.toUpperCase()} · {pending.doc.count}{" "}
            {t("trang")} · {fileSize(pending.file.size, lang)}
          </p>
          <form onSubmit={importNow}>
            <label htmlFor="book-title">{t("Tên sách")}</label>
            <input
              id="book-title"
              className="plain-input"
              required
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <label htmlFor="book-author">{t("Tác giả (tùy chọn)")}</label>
            <input
              id="book-author"
              className="plain-input"
              maxLength={180}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
            />
            {error && (
              <p role="alert" className="error">
                {t(error)}
              </p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="outline"
                onClick={cancel}
                disabled={!!busy}
              >
                {t("Hủy")}
              </button>
              <button className="primary" disabled={!!busy || !title.trim()}>
                <BookOpen />
                {t(busy) || t("Nhập và mở sách")}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal
          title={t("Xóa sách khỏi thư viện?")}
          close={() => {
            if (!busy) setRemove(null);
          }}
        >
          <p>
            {lang === "vi"
              ? "“" +
                remove.title +
                "” và các ghi chú của sách này sẽ bị xóa khỏi tài khoản."
              : "“" +
                remove.title +
                "” and its notes will be deleted from your account."}
          </p>
          {error && (
            <p role="alert" className="error">
              {t(error)}
            </p>
          )}
          <div className="dialog-actions">
            <button
              className="outline"
              disabled={!!busy}
              onClick={() => setRemove(null)}
            >
              {t("Giữ lại")}
            </button>
            <button className="danger" disabled={!!busy} onClick={deleteBook}>
              {t("Xóa sách")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
