import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    salt: text("salt").notNull(),
    verifier: text("verifier").notNull(),
    created: integer("created").notNull(),
  },
  (t) => [uniqueIndex("account_email").on(t.email)],
);
export const sessions = sqliteTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    account: text("account")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    expires: integer("expires").notNull(),
  },
  (t) => [index("session_expiry").on(t.expires)],
);
export const attempts = sqliteTable(
  "auth_attempts",
  {
    bucket: text("bucket").primaryKey(),
    hits: integer("hits").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [index("attempt_expiry").on(t.expires)],
);
export const books = sqliteTable(
  "books",
  {
    id: text("id").primaryKey(),
    owner: text("owner")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    author: text("author").notNull().default(""),
    format: text("format").notNull(),
    objectKey: text("object_key").notNull(),
    bytes: integer("bytes").notNull(),
    pages: integer("pages").notNull(),
    position: integer("position").notNull().default(0),
    paper: text("paper").notNull().default("warm"),
    created: integer("created").notNull(),
    opened: integer("opened").notNull().default(0),
  },
  (t) => [index("books_owner").on(t.owner, t.opened)],
);
export const pages = sqliteTable(
  "page_notes",
  {
    book: text("book")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    page: integer("page").notNull(),
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    revision: integer("revision").notNull(),
    updated: integer("updated").notNull(),
  },
  (t) => [primaryKey({ columns: [t.book, t.page, t.kind] })],
);
