import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import {
  type Account,
  type Book,
  type NoteBody,
  fileLimit,
  bodyLimit,
  sheetId,
  bookFields,
} from "./types";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const day = 86400000;
class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function fail(status: number, msg: string): never {
  throw new HttpError(status, msg);
}
function json(
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}
async function bounded(req: Request, max: number) {
  if (Number(req.headers.get("content-length")) > max)
    fail(413, "Dữ liệu vượt quá dung lượng cho phép.");
  const reader = req.body?.getReader();
  if (!reader) fail(400, "Thiếu nội dung.");
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      fail(413, "Dữ liệu vượt quá dung lượng cho phép.");
    }
    parts.push(value);
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    buffer.set(part, offset);
    offset += part.length;
  }
  return buffer;
}
async function decode(req: Request, max = 8192) {
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    fail(415, "Định dạng yêu cầu không hợp lệ.");
  const bytes = await bounded(req, max);
  try {
    const x = JSON.parse(new TextDecoder().decode(bytes));
    if (!x || typeof x !== "object" || Array.isArray(x)) throw Error();
    return x;
  } catch {
    fail(400, "Dữ liệu không hợp lệ.");
  }
}
function passwordKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((ok, no) =>
    scrypt(
      password,
      Buffer.from(salt, "hex"),
      32,
      { N: 16384, r: 8, p: 5, maxmem: 32 * 1024 * 1024 },
      (e, k) => (e ? no(e) : ok(k)),
    ),
  );
}
function token(req: Request) {
  const raw = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)notlib_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  return raw ? hash(raw) : "";
}
function cookie(req: Request, value: string, max?: number) {
  const u = new URL(req.url),
    local =
      u.protocol === "http:" &&
      ["localhost", "127.0.0.1", "terminal.local"].includes(u.hostname);
  return (
    "notlib_session=" +
    value +
    "; Path=/; HttpOnly; SameSite=Lax" +
    (local ? "" : "; Secure") +
    (max === undefined ? "" : "; Max-Age=" + max)
  );
}
async function throttle(
  db: D1Database,
  key: string,
  limit: number,
  now: number,
) {
  const period = 15 * 60000,
    i = Math.floor(now / period);
  const r = await db
    .prepare(
      "INSERT INTO auth_attempts(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits",
    )
    .bind(hash(key + "|" + i), (i + 1) * period)
    .first<{ hits: number }>();
  if (r && r.hits > limit)
    fail(429, "Có quá nhiều lần thử. Vui lòng thử lại sau 15 phút.");
}
async function auth(req: Request, db: D1Database, action: string, now: number) {
  if (action === "logout") {
    await db
      .prepare("DELETE FROM sessions WHERE token=?")
      .bind(token(req))
      .run();
    return json({ ok: true }, 200, { "Set-Cookie": cookie(req, "", 0) });
  }
  if (action !== "register" && action !== "login") fail(404, "Không tìm thấy.");
  const body = await decode(req),
    email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "",
    password = body.password,
    remember = body.remember === true;
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    !password.length ||
    password.length > 256
  )
    fail(400, "Kiểm tra lại email và mật khẩu.");
  if (action === "register" && password.length < 10)
    fail(400, "Mật khẩu cần ít nhất 10 ký tự.");
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) await throttle(db, "ip:" + ip, 70, now);
  await throttle(db, action + email, 18, now);
  await db.batch([
    db.prepare("DELETE FROM auth_attempts WHERE expires<?").bind(now),
    db.prepare("DELETE FROM sessions WHERE expires<?").bind(now),
  ]);
  const raw = randomBytes(32).toString("hex");
  const session = (id: string) =>
    db
      .prepare("INSERT INTO sessions(token,account,expires) VALUES(?,?,?)")
      .bind(hash(raw), id, now + day * (remember ? 30 : 1));
  let id: string;
  if (action === "register") {
    id = crypto.randomUUID();
    const salt = randomBytes(16).toString("hex"),
      verifier = (await passwordKey(password, salt)).toString("hex");
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO accounts(id,email,salt,verifier,created) VALUES(?,?,?,?,?)",
          )
          .bind(id, email, salt, verifier, now),
        session(id),
      ]);
    } catch (e) {
      if (String(e).toLowerCase().includes("unique"))
        fail(409, "Email này đã được sử dụng. Hãy đăng nhập để tiếp tục.");
      throw e;
    }
  } else {
    const a = await db
      .prepare("SELECT id,salt,verifier FROM accounts WHERE email=?")
      .bind(email)
      .first<{ id: string; salt: string; verifier: string }>();
    const candidate = await passwordKey(
      password,
      a?.salt ?? "637495eaa7c42bdccd4687904133ee5f",
    );
    const match = timingSafeEqual(
      candidate,
      Buffer.from(a?.verifier ?? "0".repeat(64), "hex"),
    );
    if (!a || !match) fail(401, "Email hoặc mật khẩu chưa đúng.");
    id = a.id;
    await session(id).run();
  }
  return json({ account: { id, email } }, action === "register" ? 201 : 200, {
    "Set-Cookie": cookie(req, raw, remember ? 30 * 86400 : undefined),
  });
}
function validNote(
  o: unknown,
  notebookCover: boolean,
  board: boolean,
): o is NoteBody {
  const b = o as NoteBody;
  if (
    !b ||
    typeof b.text !== "string" ||
    b.text.length > 160000 ||
    !Array.isArray(b.marks) ||
    b.marks.length > 3600 ||
    (b.sheets !== undefined &&
      (!notebookCover ||
        !Array.isArray(b.sheets) ||
        b.sheets.length > 10000 ||
        new Set(b.sheets).size !== b.sheets.length ||
        !b.sheets.every((id) => typeof id === "string" && sheetId.test(id))))
  )
    return false;
  const coord = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000;
  return b.marks.every(
    (m) =>
      m &&
      typeof m.id === "string" &&
      m.id.length <= 64 &&
      typeof m.color === "string" &&
      /^#[a-f\d]{6}$/i.test(m.color) &&
      (m.offsetY === undefined ||
        (board &&
          Number.isSafeInteger(m.offsetY) &&
          m.offsetY >= 0 &&
          m.offsetY <= 1000000)) &&
      (m.sheetRatio === undefined ||
        (Number.isFinite(m.sheetRatio) &&
          m.sheetRatio > 0 &&
          m.sheetRatio <= (board ? 1000000 : 64))) &&
      (m.type === "label"
        ? coord(m.x) &&
          coord(m.y) &&
          typeof m.text === "string" &&
          m.text.length <= 1500 &&
          (m.fontScale === undefined ||
            (Number.isFinite(m.fontScale) &&
              m.fontScale > 0 &&
              m.fontScale <= 500)) &&
          (m.format === undefined || m.format === "math") &&
          (m.sources === undefined ||
            (Array.isArray(m.sources) &&
              m.sources.length <= 3600 &&
              m.sources.every(
                (id) => typeof id === "string" && id.length <= 64,
              )))
        : m.type === "ink" &&
          Array.isArray(m.points) &&
          m.points.length > 0 &&
          m.points.length <= 8000 &&
          m.points.every(
            (p) =>
              Array.isArray(p) &&
              (p.length === 2 || p.length === 3) &&
              coord(p[0]) &&
              coord(p[1]) &&
              (p.length === 2 ||
                (typeof p[2] === "number" &&
                  Number.isFinite(p[2]) &&
                  p[2] >= 0 &&
                  p[2] <= 1)),
          ) &&
          (m.width === undefined ||
            (Number.isFinite(m.width) && m.width >= 1 && m.width <= 16)) &&
          (m.sensitivity === undefined ||
            (Number.isFinite(m.sensitivity) &&
              m.sensitivity >= 0 &&
              m.sensitivity <= 1)) &&
          (m.group === undefined ||
            (typeof m.group === "string" && m.group.length <= 64))),
  );
}
async function upload(
  req: Request,
  db: D1Database,
  bucket: R2Bucket,
  owner: string,
  q: URLSearchParams,
  now: number,
) {
  if (!req.headers.get("content-type")?.startsWith("application/octet-stream"))
    fail(415, "Định dạng tệp không hợp lệ.");
  const id = q.get("id") || "",
    title = (q.get("title") || "").trim(),
    author = (q.get("author") || "").trim(),
    format = q.get("format") || "",
    pages = Number(q.get("pages"));
  if (
    !/^[a-f0-9-]{36}$/i.test(id) ||
    !title ||
    title.length > 240 ||
    author.length > 180 ||
    !["pdf", "txt", "epub"].includes(format) ||
    !Number.isInteger(pages) ||
    pages < 1 ||
    pages > 50000
  )
    fail(400, "Thông tin sách không hợp lệ.");
  const previous = () =>
    db
      .prepare("SELECT " + bookFields + " FROM books WHERE id=? AND owner=?")
      .bind(id, owner)
      .first<Book>();
  const existing = await previous();
  if (existing) return json({ book: existing });
  const data = await bounded(req, fileLimit),
    header = new TextDecoder().decode(data.subarray(0, 1024));
  if (
    !data.length ||
    (format === "pdf" && !header.includes("%PDF-")) ||
    (format === "epub" && !(data[0] === 80 && data[1] === 75)) ||
    (format === "txt" && data.subarray(0, 4096).includes(0))
  )
    fail(400, "Tệp không khớp với định dạng đã chọn.");
  const key = owner + "/" + crypto.randomUUID();
  await bucket.put(key, data, {
    httpMetadata: { contentType: "application/octet-stream" },
  });
  try {
    const inserted = await db
      .prepare(
        "INSERT INTO books(id,owner,title,author,format,object_key,bytes,pages,created) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM books WHERE owner=?) + ? <= ? ON CONFLICT(id) DO NOTHING",
      )
      .bind(
        id,
        owner,
        title,
        author,
        format,
        key,
        data.length,
        pages,
        now,
        owner,
        data.length,
        250 * 1024 * 1024,
      )
      .run();
    if (!inserted.meta.changes) {
      const other = await previous();
      if (other) {
        await bucket.delete(key);
        return json({ book: other });
      }
      fail(
        409,
        "Thư viện đã đạt giới hạn 250 MB. Xóa một sách để thêm tệp mới.",
      );
    }
  } catch (e) {
    await bucket.delete(key);
    throw e;
  }
  return json(
    {
      book: {
        id,
        title,
        author,
        format,
        bytes: data.length,
        pages,
        position: 0,
        paper: "warm",
        created: now,
        opened: 0,
      },
    },
    201,
  );
}
export async function handleNotlib(
  req: Request,
  env: { DB?: D1Database; BUCKET?: R2Bucket },
): Promise<Response> {
  try {
    const u = new URL(req.url),
      [area, id, sub, pagePart, kind, ...extra] = u.pathname
        .slice(5)
        .replace(/\/$/, "")
        .split("/"),
      db = env.DB,
      bucket = env.BUCKET,
      now = Date.now();
    if (!db || !bucket) fail(503, "Kho dữ liệu chưa sẵn sàng.");
    if (!["GET", "HEAD"].includes(req.method)) {
      const origin = req.headers.get("origin");
      if (
        req.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== u.origin)
      )
        fail(403, "Yêu cầu khác nguồn.");
    }
    if (area === "auth" && id && req.method === "POST")
      return await auth(req, db, id, now);
    const sid = token(req),
      account = sid
        ? await db
            .prepare(
              "SELECT a.id,a.email FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token=? AND s.expires>?",
            )
            .bind(sid, now)
            .first<Account>()
        : null;
    if (area === "me" && req.method === "GET") return json({ account });
    if (!account) fail(401, "Đăng nhập để mở thư viện.");
    if (area !== "books" || extra.length) fail(404, "Không tìm thấy.");
    if (!id) {
      if (req.method === "POST")
        return await upload(req, db, bucket, account.id, u.searchParams, now);
      if (req.method === "GET") {
        const result = await db
          .prepare(
            "SELECT " +
              bookFields +
              " FROM books WHERE owner=? ORDER BY MAX(created,opened) DESC,title",
          )
          .bind(account.id)
          .all<Book>();
        return json({ books: result.results });
      }
      fail(405, "Thao tác không hợp lệ.");
    }
    const book = await db
      .prepare(
        "SELECT " +
          bookFields +
          ",object_key FROM books WHERE id=? AND owner=?",
      )
      .bind(id, account.id)
      .first<Book & { object_key: string }>();
    if (!book) fail(404, "Không tìm thấy sách.");
    if (sub === "file" && req.method === "GET") {
      const f = await bucket.get(book.object_key);
      if (!f) fail(404, "Tệp sách chưa có sẵn.");
      return new Response(f.body, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment",
          "Content-Length": String(f.size),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (sub === "notes") {
      const page = Number(pagePart);
      const boardPart = /^board-part-([0-9a-f]{64})$/.exec(kind ?? "");
      if (
        !pagePart ||
        !Number.isInteger(page) ||
        page < 0 ||
        page >= book.pages ||
        !(
          boardPart ||
          ["notebook", "board"].includes(kind) ||
          (kind?.startsWith("notebook-") && sheetId.test(kind.slice(9)))
        )
      )
        fail(400, "Trang ghi chú không hợp lệ.");
      if (boardPart) {
        if (req.method === "GET") {
          const row = await db
            .prepare(
              "SELECT body FROM page_notes WHERE book=? AND page=? AND kind=?",
            )
            .bind(id, page, kind)
            .first<{ body: string }>();
          if (!row) fail(404, "Không tìm thấy.");
          return json({ marks: JSON.parse(row.body) });
        }
        if (req.method !== "PUT") fail(405, "Thao tác không hợp lệ.");
        const { marks } = await decode(req, bodyLimit);
        if (!validNote({ text: "", marks }, false, true))
          fail(400, "Ghi chú không hợp lệ hoặc quá dài.");
        const encoded = JSON.stringify(marks);
        if (hash(encoded) !== boardPart[1]) fail(400, "Dữ liệu không hợp lệ.");
        await db
          .prepare(
            "INSERT INTO page_notes(book,page,kind,body,revision,updated) VALUES(?,?,?,?,1,?) ON CONFLICT(book,page,kind) DO UPDATE SET updated=excluded.updated",
          )
          .bind(id, page, kind, encoded, now)
          .run();
        return json({ saved: true });
      }
      const lookup = async () => {
        const n = await db
          .prepare(
            "SELECT body,revision FROM page_notes WHERE book=? AND page=? AND kind=?",
          )
          .bind(id, page, kind)
          .first<{ body: string; revision: number }>();
        if (!n)
          return { body: { text: "", marks: [] } as NoteBody, revision: 0 };
        const stored = JSON.parse(n.body);
        if (kind === "board" && Array.isArray(stored.parts)) {
          const body: NoteBody = { text: stored.text, marks: [] };
          if (u.searchParams.get("parts") === "1")
            return { body, parts: stored.parts, revision: n.revision };
          for (const part of stored.parts) {
            const chunk = await db
              .prepare(
                "SELECT body FROM page_notes WHERE book=? AND page=? AND kind=?",
              )
              .bind(id, page, "board-part-" + part)
              .first<{ body: string }>();
            if (!chunk) fail(503, "Kho dữ liệu chưa sẵn sàng.");
            for (const mark of JSON.parse(chunk.body)) body.marks.push(mark);
          }
          return { body, revision: n.revision };
        }
        return { body: stored as NoteBody, revision: n.revision };
      };
      if (req.method === "GET") return json(await lookup());
      if (req.method === "PUT") {
        const { body, revision, parts } = await decode(req, bodyLimit);
        if (
          !Number.isInteger(revision) ||
          revision < 0 ||
          !validNote(body, kind === "notebook", kind === "board")
        )
          fail(400, "Ghi chú không hợp lệ hoặc quá dài.");
        // Preserve the directory when an older client saves the first sheet of a notebook.
        if (kind === "notebook" && revision > 0) {
          const previous = await lookup();
          if (previous.revision === revision && previous.body.sheets?.length) {
            body.sheets = [
              ...new Set([...previous.body.sheets, ...(body.sheets ?? [])]),
            ];
            if (body.sheets.length > 10000)
              fail(400, "Ghi chú không hợp lệ hoặc quá dài.");
          }
        }
        if (parts !== undefined) {
          if (
            kind !== "board" ||
            !Array.isArray(parts) ||
            parts.length > 10000 ||
            body.marks.length ||
            !parts.every(
              (p) => typeof p === "string" && /^[0-9a-f]{64}$/.test(p),
            )
          )
            fail(400, "Dữ liệu không hợp lệ.");
          const count = await db
            .prepare(
              "SELECT COUNT(*) AS total FROM page_notes WHERE book=? AND page=? AND kind IN (SELECT 'board-part-' || value FROM json_each(?))",
            )
            .bind(id, page, JSON.stringify(parts))
            .first<number>("total");
          if (count !== new Set(parts).size)
            fail(422, "Kho dữ liệu chưa sẵn sàng.");
        }
        const content = JSON.stringify(
          parts ? { text: body.text, parts } : body,
        );
        const result =
          revision === 0
            ? await db
                .prepare(
                  "INSERT INTO page_notes(book,page,kind,body,revision,updated) VALUES(?,?,?,?,1,?) ON CONFLICT(book,page,kind) DO NOTHING",
                )
                .bind(id, page, kind, content, now)
                .run()
            : await db
                .prepare(
                  "UPDATE page_notes SET body=?,revision=revision+1,updated=? WHERE book=? AND page=? AND kind=? AND revision=?",
                )
                .bind(content, now, id, page, kind, revision)
                .run();
        if (!result.meta.changes)
          return json(
            {
              error: "Ghi chú vừa được sửa ở cửa sổ khác.",
              latest: await lookup(),
            },
            409,
          );
        if (kind === "board" && revision > 0 && revision % 24 === 0) {
          // A grace period protects multipart uploads made concurrently by another tab.
          await db
            .prepare(
              "DELETE FROM page_notes WHERE book=? AND page=? AND kind GLOB 'board-part-*' AND updated<? AND kind NOT IN (SELECT 'board-part-' || p.value FROM page_notes AS root, json_each(root.body,'$.parts') AS p WHERE root.book=? AND root.page=? AND root.kind='board')",
            )
            .bind(id, page, now - day, id, page)
            .run()
            .catch(() => {});
        }
        return json({
          revision: revision + 1,
          ...(body.sheets ? { sheets: body.sheets } : {}),
        });
      }
    }
    if (!sub && req.method === "PATCH") {
      const { position, paper } = await decode(req);
      if (
        !Number.isInteger(position) ||
        position < 0 ||
        position >= book.pages ||
        !["warm", "ink"].includes(paper)
      )
        fail(400, "Vị trí đọc không hợp lệ.");
      await db
        .prepare(
          "UPDATE books SET position=?,paper=?,opened=? WHERE id=? AND owner=?",
        )
        .bind(position, paper, now, id, account.id)
        .run();
      return json({ ok: true });
    }
    if (!sub && req.method === "DELETE") {
      await db
        .prepare("DELETE FROM books WHERE id=? AND owner=?")
        .bind(id, account.id)
        .run();
      await bucket.delete(book.object_key);
      return json({ ok: true });
    }
    fail(405, "Thao tác không hợp lệ.");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("Notlib request", e instanceof Error ? e.message : "error");
    return json({ error: "Máy chủ chưa xử lý được. Vui lòng thử lại." }, 500);
  }
}
