/**
 * PDF lesen. Hat das PDF eine Textebene, wird sie direkt mit pdf.js gelesen (schnell, fehlerfrei).
 * Bei Scans (reine Bild-PDFs) werden die Seiten gezeichnet und laufen durch die Texterkennung (ocr.ts).
 * Alles auf dem Gerät: pdf.js liegt in public/vendor/pdfjs (Precache), nichts wird an einen Dienst gesendet.
 */
import { ocrUsable, pageText, pagesLabel } from "@rezept/shared";
import { abortError, createReader, isAbort, vendorUrl, type ProgressFn, type Reader } from "./ocr.js";

/** Hat die Textebene einer Seite weniger Zeichen, gilt die Seite als Bild (Scan) und wird per Texterkennung gelesen. */
const MIN_TEXT = 20;
/** Nach so vielen Seiten mit Texterkennung wird der Worker neu gestartet (hält den Speicher auf dem iPhone klein). */
const RECYCLE_AFTER = 8;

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
  cleanup(): void;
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

export interface PdfRead {
  /** Text aller Seiten, Seiten durch Leerzeilen getrennt */
  text: string;
  /** "pdf" = nur Textebenen gelesen, "ocr" = mindestens eine Seite per Texterkennung gelesen, "" = nichts gelesen */
  how: "pdf" | "ocr" | "";
  /** Zahl der Seiten im PDF */
  pages: number;
  /** davon per Texterkennung gelesen (Seiten ohne Textebene, z. B. Scans) */
  ocrPages: number;
  /** Seiten ohne Textebene, auf denen die Texterkennung keinen lesbaren Text fand (Fotos, Grafiken, Handschrift) */
  skipped: number[];
  /** Seiten, die nicht gelesen werden konnten (Nummern) */
  failed: number[];
  notes: string[];
}

/**
 * Ganze PDF-Datei lesen, alle Seiten. Je Seite: Hat sie eine Textebene, wird sie direkt gelesen (schnell, fehlerfrei); sonst (Scan, Bild) wird
 * die Seite gezeichnet und per Texterkennung gelesen. So bleibt auch ein PDF aus Text- und Bildseiten vollständig.
 * Bei Abbruch durch den Nutzer wird ein AbortError geworfen (`isAbort`).
 */
export async function readPdf(file: Blob, opts: { signal?: AbortSignal; onProgress?: ProgressFn } = {}): Promise<PdfRead> {
  const { signal, onProgress } = opts;
  const notes: string[] = [];
  const parts: string[] = [];
  const failed: number[] = [];
  const skipped: number[] = [];
  let pages = 0;
  let ocrPages = 0;
  let reader: Reader | undefined;
  let sinceStart = 0;
  onProgress?.("PDF wird gelesen …", 0);
  try {
    await withPdf(file, async (doc) => {
      pages = doc.numPages;
      for (let p = 1; p <= pages; p++) {
        if (signal?.aborted) throw abortError();
        const of = pages > 1 ? ` (Seite ${p} von ${pages})` : "";
        onProgress?.(`PDF wird gelesen …${of}`, (p - 1) / pages);
        const pg = await doc.getPage(p);
        try {
          const tc = await pg.getTextContent();
          let text = pageText(
            tc.items
              .filter((i) => typeof i.str === "string")
              .map((i) => ({ str: i.str!, x: i.transform[4]!, y: i.transform[5]!, w: i.width, h: i.height || Math.hypot(i.transform[2]!, i.transform[3]!) })),
          );
          if (text.replace(/\s/g, "").length < MIN_TEXT) {
            // keine Textebene: Seite zeichnen und Text erkennen
            const v0 = pg.getViewport({ scale: 1 });
            const v = pg.getViewport({ scale: Math.min(3, 2400 / Math.max(v0.width, v0.height)) });
            const c = document.createElement("canvas");
            c.width = Math.ceil(v.width);
            c.height = Math.ceil(v.height);
            try {
              await pg.render({ canvasContext: c.getContext("2d")!, canvas: c, viewport: v }).promise;
              reader ??= createReader();
              const r = await reader.read(c, { ...(signal ? { signal } : {}), onProgress: (t, f) => onProgress?.(`${t}${of}`, (p - 1 + f) / pages) });
              // Fotos und Handschrift ergeben Zeichensalat (Sicherheit 25–32 gegenüber über 90 bei Druckschrift): nicht übernehmen
              if (ocrUsable(r)) {
                text = r.text;
                ocrPages++;
              } else {
                text = "";
                skipped.push(p);
              }
              if (++sinceStart >= RECYCLE_AFTER) {
                await reader.close();
                sinceStart = 0;
              }
            } finally {
              c.width = c.height = 0;
            }
          }
          if (text.trim()) parts.push(text.trim());
        } catch (e) {
          if (isAbort(e)) throw e;
          console.warn(`Seite ${p} lesen fehlgeschlagen`, e);
          failed.push(p);
        } finally {
          pg.cleanup();
        }
      }
    });
  } catch (e) {
    if (isAbort(e)) throw e;
    console.warn("PDF lesen fehlgeschlagen", e);
    if (!pages) notes.push("Das PDF konnte nicht gelesen werden.");
    else notes.push("Das Lesen des PDFs wurde unterbrochen.");
  } finally {
    await reader?.close();
  }
  if (failed.length) notes.push(`${pagesLabel(failed)} ${failed.length === 1 ? "konnte" : "konnten"} nicht gelesen werden.`);
  const text = parts.join("\n\n");
  if (pages && !text.trim() && !notes.length) {
    notes.push(
      skipped.length
        ? "Im PDF wurde kein lesbarer Text gefunden. Es besteht aus Bildern oder Handschrift; die Texterkennung im Gerät liest nur Gedrucktes."
        : "Es konnte kaum Text erkannt werden.",
    );
  }
  return { text, how: !text.trim() ? "" : ocrPages ? "ocr" : "pdf", pages, ocrPages, skipped, failed, notes };
}
