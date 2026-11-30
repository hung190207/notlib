# Notlib

Notlib is a personal reading room with email and password accounts. Each reader can import books, change paper mode and write in a lined notebook or on a whiteboard beside each page. Files and notes belong to the signed-in account.

[Open Notlib](https://notlib.hung192.dev)

## Project structure

| Path | Contents |
| --- | --- |
| `app/` | Library, book reader, notebook, whiteboard and API routes |
| `lib/` | Book parsing, handwriting recognition, LaTeX, authentication and note storage |
| `db/`, `drizzle/` | Database schema and migration for a new, empty D1 database |
| `worker/` | Cloudflare Worker entry point |
| `public/` | Artwork, fonts, PDF and OCR assets, and third-party notices |
| `scripts/` | Local development and build tools |

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_notlib.sql
npm run dev
```

Apply the migration once per new local database. For deployment, the project uses the D1 binding `DB` for accounts, sessions, books and revisioned notes, and the R2 binding `BUCKET` for original files.

## Reading and writing

PDF preserves the original layout. EPUB and UTF-8 TXT reflow into reading pages. A book can be up to 25 MiB, and each account has 250 MiB for book files. The reading position and paper setting are stored with the book.

Each page has its own notebook and whiteboard. Choose **Keyboard** or **Pen tablet** on either surface. In pen mode, set the nib width, pressure sensitivity and ink colour. **Auto-recognize** formats clear printable ASCII as handwriting. **Keep ink** preserves drawings, accents and other scripts. Recognized labels keep their original pressure samples so they can be restored after reopening a book.

In the notebook, type inline or display LaTeX, or choose **LaTeX** to insert a formula with a live preview. **Pen tablet → Math** recognizes common mathematical symbols and simple expressions. You can edit the resulting LaTeX or restore the original strokes. Typesetting, stroke matching and OCR run on the device. Concurrent edits from two windows still use revision checks.

Choose **Tiếng Việt** or **English** from the header. The preference is remembered on the device. Books and personal notes retain their own language.

The original three-chapter sample “Giữa những tán rừng” is available on the cover. Preview notes stay in memory. Importing the sample in an account makes its notes persistent.

Fonts, KaTeX, PDF.js, JSZip and the Tesseract runtime are bundled locally. Third-party notices are included under `public/licenses` and in the asset directories.

### Paper and pen shortcuts

Each book page starts with one notebook sheet. **New page** adds a separate sheet beside the same reading page. The whiteboard extends downward as you scroll. Large boards save in pieces so adding more ink can reuse previously saved strokes.

In pen mode, select **Eraser** or right-click the writing surface to switch to the eraser. Press **E** to switch between pen and eraser. Drag across a stroke or a converted label to erase it. **Ctrl+Z** (or **Cmd+Z**) undoes the most recent stroke or eraser gesture. **Ctrl+Shift+Z** redoes it. These shortcuts leave normal text editing available inside fields.

Recognition combines local handwriting classification, line OCR and spatial math layout. Fractions, roots, limits, subscripts and superscripts use relative stroke positions. Editable candidates and original ink remain available. Classifier weights are derived from Martin Thoma's HWRT handwritten symbol dataset. See [model credits and license](public/licenses/ink-model.txt).
