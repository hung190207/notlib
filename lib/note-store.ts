import { api, jsonOptions, ApiError, errorText } from "./client-api";
import { emptyBody, type NoteBody, type PageNote } from "./types";
type Entry = {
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
    e.loading = api<PageNote>("books/" + this.id + "/notes/" + key)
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
    e.sending = api<{ revision: number }>(
      "books/" + this.id + "/notes/" + key,
      jsonOptions("PUT", { revision: e.revision, body: e.body }),
    )
      .then((n) => {
        e.revision = n.revision;
        e.saved = version;
      })
      .catch((err) => {
        e.issue = errorText(err);
        if (err instanceof ApiError && err.status === 409)
          e.conflict = err.data.latest as PageNote;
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
    if (mine) void this.flush(key);
    else {
      e.body = n.body;
      e.version++;
      e.saved = e.version;
    }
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
