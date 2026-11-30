export type Format = "pdf" | "epub" | "txt";
export type Paper = "warm" | "ink";
export type NoteKind = "notebook" | "board";
export type Account = { id: string; email: string };
export type Book = {
  id: string;
  title: string;
  author: string;
  format: Format;
  bytes: number;
  pages: number;
  position: number;
  paper: Paper;
  created: number;
  opened: number;
};
export type Point = [number, number, number?];
export type Ink = {
  type: "ink";
  id: string;
  points: Point[];
  color: string;
  sheetRatio?: number;
  offsetY?: number;
  group?: string;
  width?: number;
  sensitivity?: number;
};
export type Label = {
  type: "label";
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  sheetRatio?: number;
  offsetY?: number;
  format?: "math";
  fontScale?: number;
  sources?: string[];
};
export type Mark = Ink | Label;
export type NoteBody = { text: string; marks: Mark[]; sheets?: string[] };
export const sheetId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type PageNote = { revision: number; body: NoteBody };
export const emptyBody = (): NoteBody => ({ text: "", marks: [] });
export const fileLimit = 25 * 1024 * 1024;
export const bodyLimit = 850000;
export const bookFields =
  "id,title,author,format,bytes,pages,position,paper,created,opened";
