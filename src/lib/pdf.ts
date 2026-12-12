/**
 * PDF lesen. Hat das PDF eine Textebene, wird sie direkt mit pdf.js gelesen (schnell, fehlerfrei).
 * Bei Scans (reine Bild-PDFs) werden die Seiten gezeichnet und laufen durch die Texterkennung (ocr.ts).
 * Alles auf dem Gerät: pdf.js liegt in public/vendor/pdfjs (Precache), nichts wird an einen Dienst gesendet.
 */
import { pagesText, type TextPart } from "@rezept/shared";
import { abortError, isAbort, readImage, vendorUrl, type ProgressFn } from "./ocr.js";

/** Höchstzahl gelesener Seiten (ein Rezept ist selten länger) */
export const MAX_TEXT_PAGES = 10;
export const MAX_SCAN_PAGES = 4;

// --- minimale Typen für pdf.js (die Bibliothek wird als fertige Datei aus public/vendor geladen) ---
interface PdfTextItem {
  str?: string;
  transform: number[];
  width: number;
  height: number;
}
interface PdfViewport {
  width: number;
  height: number;
}
interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  getViewport(o: { scale: number }): PdfViewport;
  render(o: { canvasContext: CanvasRenderingContext2D; canvas: HTMLCanvasElement; viewport: PdfViewport }): { promise: Promise<void> };
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}
interface PdfTask {
  promise: Promise<PdfDoc>;
  destroy(): Promise<void>;
}
interface PdfModule {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(o: { data: Uint8Array; isEvalSupported: boolean; useSystemFonts: boolean }): PdfTask;
}

let lib: PdfModule | undefined;

/** PDF öffnen (Bibliothek erst beim ersten Mal laden), `fn(doc)` ausführen und aufräumen. */
async function withPdf<T>(file: Blob, fn: (doc: PdfDoc) => Promise<T>): Promise<T> {
  lib ??= (await import(/* @vite-ignore */ vendorUrl("pdfjs/pdf.min.mjs"))) as PdfModule;
  lib.GlobalWorkerOptions.workerSrc = vendorUrl("pdfjs/pdf.worker.min.mjs");
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: false });
  try {
    return await fn(await task.promise);
  } finally {
    await task.destroy();
  }
}

/** Text der Textebene (erste Seiten); leer bei reinen Bild-PDFs (Scans). `pages` ist die Gesamtzahl, `read` die gelesene Zahl. */
export function pdfText(file: Blob): Promise<{ text: string; pages: number; read: number }> {
  return withPdf(file, async (doc) => {
    const n = Math.min(doc.numPages, MAX_TEXT_PAGES);
    const pages: TextPart[][] = [];
    for (let p = 1; p <= n; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      pages.push(
        tc.items
          .filter((i) => typeof i.str === "string")
          .map((i) => ({ str: i.str!, x: i.transform[4]!, y: i.transform[5]!, w: i.width, h: i.height || Math.hypot(i.transform[2]!, i.transform[3]!) })),
      );
    }
    return { text: pagesText(pages), pages: doc.numPages, read: n };
  });
}

/** Seiten eines Bild-PDFs (Scan) mit pdf.js als Leinwand zeichnen und je Seite die Texterkennung laufen lassen. */
export function pdfScanText(file: Blob, opts: { signal?: AbortSignal; onProgress?: ProgressFn } = {}): Promise<{ text: string; pages: number; read: number }> {
  return withPdf(file, async (doc) => {
    const n = Math.min(doc.numPages, MAX_SCAN_PAGES);
    const out: string[] = [];
    for (let p = 1; p <= n; p++) {
      if (opts.signal?.aborted) throw abortError();
      const pg = await doc.getPage(p);
      const v0 = pg.getViewport({ scale: 1 });
      const v = pg.getViewport({ scale: Math.min(3, 2400 / Math.max(v0.width, v0.height)) });
      const c = document.createElement("canvas");
      c.width = Math.ceil(v.width);
      c.height = Math.ceil(v.height);
      await pg.render({ canvasContext: c.getContext("2d")!, canvas: c, viewport: v }).promise;
      try {
        const r = await readImage(c, {
          ...(opts.signal ? { signal: opts.signal } : {}),
          onProgress: (t, f) => opts.onProgress?.(n > 1 ? `${t} (Seite ${p} von ${n})` : t, (p - 1 + f) / n),
        });
        out.push(r.text.trim());
      } finally {
        c.width = c.height = 0;
      }
    }
    return { text: out.filter(Boolean).join("\n\n"), pages: doc.numPages, read: n };
  });
}

export interface PdfRead {
  text: string;
  /** "pdf" = Textebene gelesen, "ocr" = Seiten als Bild erkannt, "" = nichts gelesen */
  how: "pdf" | "ocr" | "";
  notes: string[];
}

/** PDF-Datei lesen (Textebene, sonst Texterkennung). Bei Abbruch durch den Nutzer wird ein AbortError geworfen (`isAbort`). */
export async function readPdf(file: Blob, opts: { signal?: AbortSignal; onProgress?: ProgressFn } = {}): Promise<PdfRead> {
  const notes: string[] = [];
  const more = (read: number, pages: number): void => {
    if (pages > read) notes.push(`Es wurden nur die ersten ${read} von ${pages} Seiten gelesen.`);
  };
  opts.onProgress?.("PDF wird gelesen …", 0);
  try {
    const t = await pdfText(file);
    if (t.text.trim().length >= 20) {
      more(t.read, t.pages);
      return { text: t.text, how: "pdf", notes };
    }
  } catch (e) {
    console.warn("PDF lesen fehlgeschlagen", e);
    notes.push("Das PDF konnte nicht gelesen werden.");
  }
  if (opts.signal?.aborted) throw abortError();
  if (!notes.length) opts.onProgress?.("Scan erkannt – Text wird erkannt …", 0);
  try {
    const s = await pdfScanText(file, opts);
    more(s.read, s.pages);
    if (s.text.trim().length < 20) notes.push("Es konnte kaum Text erkannt werden.");
    return { text: s.text, how: "ocr", notes };
  } catch (e) {
    if (isAbort(e)) throw e;
    console.warn("Texterkennung für PDF fehlgeschlagen", e);
    return { text: "", how: "", notes: [...notes, "Die Texterkennung hat nicht funktioniert."] };
  }
}
