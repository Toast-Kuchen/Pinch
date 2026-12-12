/**
 * Texterkennung auf dem Gerät: Bild laden, drehen, zuschneiden, geradestellen (Leinwand), aufbereiten (@rezept/shared imgprep)
 * und mit Tesseract.js lesen. Alles läuft lokal (public/vendor/tesseract, im Precache des Service Workers);
 * es wird nichts an einen Dienst gesendet. Tesseract bekommt immer ausdrücklich lokale Pfade, sonst lädt es von einem CDN.
 * Das Vorgehen entspricht dem Schwesterprojekt TripBase.
 */
import * as P from "@rezept/shared";
import type { LayoutWord, Rect } from "@rezept/shared";

/** Längste Kante des Bildes für die Erkennung (Pixel). Größer kostet auf dem iPhone viel Speicher. */
const MAX_EDGE = 2600;

/** Drehung/Ausschnitt/Neigung für die Aufbereitung */
export interface RenderOptions {
  /** Drehung in 90°-Schritten im Uhrzeigersinn */
  k?: number;
  /** Ausschnitt in Bruchteilen des gedrehten Bildes */
  crop?: Rect | null;
  /** Neigung in Grad (gegen den Uhrzeigersinn geradestellen) */
  skew?: number;
  /** längste Kante in Pixeln */
  max?: number;
}

export type Source = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

/** Fortschritt: Text und Anteil 0–1 */
export type ProgressFn = (text: string, fraction: number) => void;

export interface ReadOptions {
  k?: number;
  crop?: Rect | null;
  onProgress?: ProgressFn;
  signal?: AbortSignal;
}

export interface ReadResult {
  text: string;
  /** mittlere Sicherheit der Erkennung 0–100 */
  conf: number;
  /** Drehung, mit der gelesen wurde (0–3) */
  k: number;
  /** Neigung in Grad, um die geradegestellt wurde */
  skew: number;
  /** Schärfemaß (niedrig = unscharf) */
  sharp: number;
}

// --- minimale Typen für Tesseract.js (die Bibliothek wird als fertige Datei aus public/vendor geladen) ---
interface TessWord {
  text: string;
  confidence: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}
interface TessData {
  text?: string;
  confidence?: number;
  blocks?: { paragraphs: { lines: { words: TessWord[] }[] }[] }[] | null;
}
interface TessWorker {
  recognize(image: Blob, options: Record<string, unknown>, output: Record<string, boolean>): Promise<{ data: TessData }>;
  terminate(): Promise<unknown>;
}
interface TessModule {
  createWorker(lang: string, oem: number, options: Record<string, unknown>): Promise<TessWorker>;
}

/** Fehler beim Abbrechen durch den Nutzer */
export function abortError(): Error {
  const e = new Error("abgebrochen");
  e.name = "AbortError";
  return e;
}
export const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === "AbortError";

const SIMD_TEST = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11);
const hasSimd = (): boolean => {
  try {
    return WebAssembly.validate(SIMD_TEST);
  } catch {
    return false;
  }
};

/** Adresse einer Datei aus public/vendor (die App liegt unter /Pinch/, darum immer über BASE_URL) */
export const vendorUrl = (path: string): string => new URL(`${import.meta.env.BASE_URL}vendor/${path}`, location.href).href;

let tess: TessModule | undefined;

const sizeOf = (s: Source): [number, number] => {
  const a = s as { naturalWidth?: number; width: number; naturalHeight?: number; height: number };
  return [a.naturalWidth || a.width, a.naturalHeight || a.height];
};

const newCanvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** Bilddatei laden; die EXIF-Drehung (Foto im Hochformat) wendet der Browser selbst an. */
export async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    console.warn("createImageBitmap fehlgeschlagen", e);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

/**
 * Quelle (Bild oder Leinwand) um k·90° im Uhrzeigersinn drehen, auf den Bruchteil-Ausschnitt `crop` zuschneiden und ggf. um `skew` Grad
 * gegen den Uhrzeigersinn geradestellen; die längere Kante ist höchstens `max` Pixel lang. Weißer Hintergrund.
 */
export function render(src: Source, { k = 0, crop = null, skew = 0, max = MAX_EDGE }: RenderOptions = {}): HTMLCanvasElement {
  const [sw, sh] = sizeOf(src);
  const q = ((k % 4) + 4) % 4;
  const rw = q % 2 ? sh : sw;
  const rh = q % 2 ? sw : sh;
  const r = P.rectPx(crop || { x: 0, y: 0, w: 1, h: 1 }, rw, rh);
  const s = Math.min(1, max / Math.max(r.w, r.h));
  const cw = r.w * s;
  const ch = r.h * s;
  const a = (skew * Math.PI) / 180;
  const ca = Math.abs(Math.cos(a));
  const sa = Math.abs(Math.sin(a));
  const c = newCanvas(cw * ca + ch * sa, cw * sa + ch * ca);
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.translate(c.width / 2, c.height / 2);
  if (a) x.rotate(-a);
  x.translate(-cw / 2, -ch / 2);
  x.scale(s, s);
  x.translate(-r.x, -r.y);
  if (q === 1) x.translate(rw, 0);
  else if (q === 2) x.translate(rw, rh);
  else if (q === 3) x.translate(0, rh);
  if (q) x.rotate((q * Math.PI) / 2);
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0);
  return c;
}

const gray = (c: HTMLCanvasElement): Uint8Array => {
  const d = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  return P.toGray(d.data, c.width, c.height);
};

export interface Analysis {
  skew: number;
  ratio: number;
  box: Rect | null;
  sharp: number;
}

/** Analyse einer Ansicht: Neigung der Zeilen, Zeilen-/Spaltenverhältnis (liegt die Seite quer?), Schrift-Rahmen, Schärfe. Arbeitet auf höchstens 1000 px. */
export function analyze(src: Source, k = 0, crop: Rect | null = null): Analysis {
  const c = render(src, { k, crop, max: 1000 });
  const g = gray(c);
  P.flatten(g, c.width, c.height);
  P.stretch(g);
  const sharp = P.sharpness(g, c.width, c.height);
  const m = P.ink(g, c.width, c.height);
  return { skew: P.skewAngle(m, c.width, c.height), ratio: P.lineRatio(m, c.width, c.height), box: P.inkBox(m, c.width, c.height), sharp };
}

/** Aufbereitetes Bild für die Erkennung: gedreht, zugeschnitten, geradegestellt, Beleuchtung ausgeglichen, Kontrast gestreckt, nachgeschärft (Graustufen). */
export function prepare(src: Source, opts: RenderOptions = {}): HTMLCanvasElement {
  const c = render(src, opts);
  const { width: w, height: h } = c;
  let g = gray(c);
  P.flatten(g, w, h);
  P.stretch(g);
  g = P.sharpen(g, w, h, 0.5);
  const x = c.getContext("2d")!;
  const d = x.createImageData(w, h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    d.data[j] = d.data[j + 1] = d.data[j + 2] = g[i]!;
    d.data[j + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c;
}

const toBlob = (c: HTMLCanvasElement): Promise<Blob> =>
  new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht umgewandelt werden"))), "image/png"));

/** Tesseract-Worker (deutsch, nur LSTM) mit ausschließlich lokalen Pfaden starten. `log` bekommt den Fortschritt 0–1 der Erkennung. */
async function start(log?: (fraction: number) => void): Promise<TessWorker> {
  tess ??= ((await import(/* @vite-ignore */ vendorUrl("tesseract/tesseract.esm.min.js"))) as { default: TessModule }).default;
  return tess.createWorker("deu", 1, {
    workerPath: vendorUrl("tesseract/worker.min.js"),
    corePath: vendorUrl(hasSimd() ? "tesseract/tesseract-core-simd-lstm.js" : "tesseract/tesseract-core-lstm.js"),
    langPath: vendorUrl("tesseract").replace(/\/$/, ""),
    workerBlobURL: false,
    cacheMethod: "none",
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") log?.(m.progress);
    },
  });
}

/** Ein Tesseract-Lauf: Text, mittlere Sicherheit, die Zahl sicher erkannter Wörter und die Wörter mit Position (für die Spaltenerkennung). */
async function run(w: TessWorker, c: HTMLCanvasElement): Promise<{ text: string; conf: number; good: number; words: LayoutWord[] }> {
  const r = (await w.recognize(await toBlob(c), {}, { text: true, blocks: true })).data;
  const words = (r.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
  const good = words.filter((x) => x.confidence >= 75 && /\p{L}{2,}|\d{2,}/u.test(x.text)).length;
  const boxed: LayoutWord[] = words.flatMap((x) => (x.bbox ? [{ s: x.text, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1, conf: x.confidence }] : []));
  return { text: r.text || "", conf: r.confidence || 0, good, words: boxed };
}

/** Leser für mehrere Bilder nacheinander: Der Tesseract-Worker wird beim ersten Lesen gestartet und wiederverwendet (spart bei PDFs mit vielen Seiten die Startzeit). */
export interface Reader {
  /** Ein Bild lesen (Ausrichtung prüfen, aufbereiten, Text erkennen). Bei Abbruch durch den Nutzer wird ein AbortError geworfen (`isAbort`). */
  read(src: Source, opts?: ReadOptions): Promise<ReadResult>;
  /** Worker beenden (gibt den Speicher frei). Ein späteres `read` startet wieder einen neuen Worker. */
  close(): Promise<void>;
}

export function createReader(): Reader {
  let w: TessWorker | undefined;
  let log: ((fraction: number) => void) | undefined;

  const read = async (src: Source, { k = 0, crop = null, onProgress, signal }: ReadOptions = {}): Promise<ReadResult> => {
    const check = (): void => {
      if (signal?.aborted) throw abortError();
    };
    onProgress?.("Bild wird aufbereitet …", 0);
    const a = analyze(src, k, crop);
    check();
    let kk = k;
    log = (f) => onProgress?.("Text wird erkannt …", f);
    w ??= await start((f) => log?.(f));
    check();
    // quer liegende Seite: beide Drehrichtungen kurz anlesen (kleine Fassung) und die bessere nehmen
    if (a.ratio < 0.8) {
      onProgress?.("Ausrichtung wird geprüft …", 0);
      const t: [number, { good: number }][] = [];
      for (const d of [1, 3]) {
        t.push([d, await run(w, prepare(src, { k: k + d, crop, max: 1100 }))]);
        check();
      }
      t.sort((x, y) => y[1].good - x[1].good);
      if (t[0]![1].good >= 3) kk = k + t[0]![0];
    }
    const a2 = kk === k ? a : analyze(src, kk, crop);
    const skew = Math.abs(a2.skew) >= 0.4 ? a2.skew : 0;
    check();
    onProgress?.("Text wird erkannt …", 0);
    let r = await run(w, prepare(src, { k: kk, crop, skew }));
    check();
    // kaum Text: vielleicht steht die Seite auf dem Kopf
    if (r.good < 8) {
      const r2 = await run(w, prepare(src, { k: kk + 2, crop, skew: 0, max: 1600 }));
      check();
      if (r2.good > r.good + 3) {
        kk += 2;
        r = await run(w, prepare(src, { k: kk, crop, skew }));
        check();
      }
    }
    // Zweispaltige Seiten (Zutatentabelle | Schritte) und Zeichensalat aus Fotos: nach Position neu ordnen; sonst gilt der Text von Tesseract
    const lay = P.layoutText(r.words);
    return { text: lay ? lay.text : r.text, conf: r.conf, k: ((kk % 4) + 4) % 4, skew, sharp: a.sharp };
  };

  const close = async (): Promise<void> => {
    const old = w;
    w = undefined;
    log = undefined;
    try {
      await old?.terminate();
    } catch {
      /* Worker war schon beendet */
    }
  };

  return {
    // Nach einem Fehler oder Abbruch ist der Worker möglicherweise mitten in einem Lauf: neu starten statt weiterverwenden
    read: async (src, opts) => {
      try {
        return await read(src, opts);
      } catch (e) {
        await close();
        throw e;
      }
    },
    close,
  };
}

/**
 * Ein einzelnes Bild lesen: Ausrichtung prüfen, aufbereiten, Text erkennen. Der Worker wird danach beendet (spart Speicher auf dem iPhone).
 * Bei Abbruch durch den Nutzer wird ein AbortError geworfen (`isAbort`).
 */
export async function readImage(src: Source, opts: ReadOptions = {}): Promise<ReadResult> {
  const reader = createReader();
  try {
    return await reader.read(src, opts);
  } finally {
    await reader.close();
  }
}
