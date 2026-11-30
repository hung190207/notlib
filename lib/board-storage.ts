import { api, jsonOptions } from "./client-api";
import type { Mark, NoteBody, PageNote } from "./types";

export type WireNote = PageNote & { parts?: string[] };
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");

export async function openBoard(
  url: string,
  note: WireNote,
  known: Set<string>,
) {
  if (!note.parts) return note;
  const marks: Mark[] = [];
  for (let i = 0; i < note.parts.length; i += 6) {
    const batch = note.parts.slice(i, i + 6);
    const chunks = await Promise.all(
      batch.map((id) => api<{ marks: Mark[] }>(url + "-part-" + id)),
    );
    for (const chunk of chunks)
      for (const mark of chunk.marks) marks.push(mark);
    batch.forEach((id) => known.add(id));
  }
  return { revision: note.revision, body: { ...note.body, marks } };
}
export async function packBoard(
  url: string,
  body: NoteBody,
  known: Set<string>,
) {
  if (
    body.marks.length < 1200 &&
    encoder.encode(JSON.stringify(body)).length < 520000
  )
    return { body };
  const chunks: Mark[][] = [];
  let current: Mark[] = [],
    size = 0;
  for (const mark of body.marks) {
    const bytes = encoder.encode(JSON.stringify(mark)).length + 1;
    if (current.length && (size + bytes > 240000 || current.length >= 240)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(mark);
    size += bytes;
  }
  if (current.length) chunks.push(current);
  const parts: string[] = [];
  // Immutable pieces make a partially uploaded board invisible until its revision is committed.
  for (const marks of chunks) {
    const digest = hex(
      await crypto.subtle.digest(
        "SHA-256",
        encoder.encode(JSON.stringify(marks)),
      ),
    );
    if (!known.has(digest)) {
      await api(url + "-part-" + digest, jsonOptions("PUT", { marks }));
      known.add(digest);
    }
    parts.push(digest);
  }
  return { body: { text: body.text, marks: [] }, parts };
}
