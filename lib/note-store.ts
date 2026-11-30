import { api, jsonOptions, ApiError, errorText } from "./client-api";
import { emptyBody, type NoteBody, type PageNote } from "./types";
import { openBoard, packBoard, type WireNote } from "./board-storage";
type Entry = {
  parts: Set<string>;
  body: NoteBody;
  revision: number;
  version: number;
  saved: number;
  ready: boolean;
  issue: string;
  conflict?: PageNote;
  sending?: Promise<void>;
  loading?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
};
export class NoteStore {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  constructor(private id: string | null) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private notify() {
    this.listeners.forEach((fn) => fn());
  }
  get(key: string) {
    let e = this.entries.get(key);
    if (!e) {
      e = {
        body: emptyBody(),
        parts: new Set(),
        revision: 0,
        version: 0,
        saved: 0,
        ready: !this.id,
        issue: "",
      };
      this.entries.set(key, e);
    }
    return e;
  }
  async load(key: string) {
    const e = this.get(key);
    if (e.ready || e.loading) return e.loading;
    e.issue = "";
    const url = "books/" + this.id + "/notes/" + key;
    const board = key.endsWith("/board");
    e.loading = api<WireNote>(url + (board ? "?parts=1" : ""))
      .then((n) => (board ? openBoard(url, n, e.parts) : n))
      .then((n) => {
        e.body = n.body;
        e.revision = n.revision;
        e.ready = true;
      })
      .catch((err) => {
        e.issue = errorText(err);
      })
      .finally(() => {
        e.loading = undefined;
        this.notify();
      });
    return e.loading;
  }
  edit(key: string, body: NoteBody) {
    const e = this.get(key);
    if (!e.ready || body === e.body) return;
    e.body = body;
    e.version++;
    e.issue = "";
    if (this.id) {
      clearTimeout(e.timer);
      e.timer = setTimeout(() => void this.flush(key), 500);
    } else e.saved = e.version;
    this.notify();
  }
  addSheet(key: string) {
    const root = this.get(key);
    if (
      !root.ready ||
      root.conflict ||
      (root.body.sheets?.length ?? 0) >= 10000
    )
      return;
    const id = crypto.randomUUID();
    this.edit(key, { ...root.body, sheets: [...(root.body.sheets ?? []), id] });
    this.get(key + "-" + id).ready = true;
    return id;
  }
  async flush(key: string): Promise<boolean> {
    const e = this.get(key);
    clearTimeout(e.timer);
    if (!this.id || e.saved === e.version) return true;
    if (e.conflict) return false;
    if (e.sending) {
      await e.sending;
      return e.issue || e.conflict ? false : this.flush(key);
    }
    const version = e.version;
    e.issue = "";
    const url = "books/" + this.id + "/notes/" + key;
    const body = e.body,
      revision = e.revision,
      board = key.endsWith("/board");
    e.sending = (async () => {
      const packed = board ? await packBoard(url, body, e.parts) : { body };
      const n = await api<{ revision: number; sheets?: string[] }>(
        url + (board ? "?parts=1" : ""),
        jsonOptions("PUT", { revision, ...packed }),
      );
      if (board) e.parts = new Set("parts" in packed ? packed.parts : []);
      return n;
    })()
      .then((n) => {
        e.revision = n.revision;
        e.saved = version;
        if (n.sheets) {
          const sheets = [...new Set([...n.sheets, ...(e.body.sheets ?? [])])];
          if (sheets.join() !== e.body.sheets?.join())
            e.body = { ...e.body, sheets };
        }
      })
      .catch(async (err) => {
        e.issue = errorText(err);
        if (err instanceof ApiError && err.status === 409 && err.data.latest) {
          const note = err.data.latest as WireNote;
          try {
            e.conflict = board ? await openBoard(url, note, e.parts) : note;
          } catch (error) {
            e.issue = errorText(error);
            e.parts.clear();
          }
        }
        if (err instanceof ApiError && err.status === 422) e.parts.clear();
      })
      .finally(() => {
        e.sending = undefined;
        this.notify();
      });
    this.notify();
    await e.sending;
    return e.issue || e.conflict
      ? false
      : e.saved === e.version
        ? true
        : this.flush(key);
  }
  resolve(key: string, mine: boolean) {
    const e = this.get(key),
      n = e.conflict;
    if (!n) return;
    e.revision = n.revision;
    e.conflict = undefined;
    e.issue = "";
    const localPapers = e.body.sheets ?? [],
      remotePapers = n.body.sheets ?? [];
    const sheets = [...new Set([...remotePapers, ...localPapers])];
    e.body = mine ? e.body : n.body;
    if (sheets.length) e.body = { ...e.body, sheets };
    e.version++;
    if (mine || sheets.length > remotePapers.length) void this.flush(key);
    else e.saved = e.version;
    this.notify();
  }
  async flushAll() {
    return (
      await Promise.all([...this.entries.keys()].map((k) => this.flush(k)))
    ).every(Boolean);
  }
  dirty() {
    return [...this.entries.values()].some((e) => e.version !== e.saved);
  }
}
