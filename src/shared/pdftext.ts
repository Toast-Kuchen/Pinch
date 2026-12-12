/**
 * Text einer PDF-Seite aus den Textteilen der Textebene (pdf.js) zusammensetzen. Rein, ohne DOM.
 * Die Teile kommen mit Position (y wächst nach oben wie im PDF); daraus entstehen Zeilen von links nach rechts,
 * größere senkrechte Lücken werden zu Leerzeilen (Absätze, Abschnitte wie „Zutaten“ und „Zubereitung“).
 */

export interface TextPart {
  str: string;
  x: number;
  y: number;
  /** Breite des Teils */
  w?: number;
  /** Höhe (Schriftgröße) des Teils */
  h?: number;
}

const DEFAULT_H = 10;

interface Line {
  y: number;
  h: number;
  parts: TextPart[];
}

/** Setzt die Teile einer Seite zu Text zusammen: eine Zeile je Textzeile, Leerzeile bei deutlich größerem Zeilenabstand. */
export function pageText(items: readonly TextPart[]): string {
  const parts = items.filter((i) => i && typeof i.str === "string" && i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const p of parts) {
    const h = p.h || DEFAULT_H;
    const line = lines.find((l) => Math.abs(l.y - p.y) <= Math.max(2, 0.45 * h));
    if (line) {
      line.parts.push(p);
      line.h = Math.max(line.h, h);
    } else {
      lines.push({ y: p.y, h, parts: [p] });
    }
  }
  lines.sort((a, b) => b.y - a.y);

  const out: string[] = [];
  let prev: Line | null = null;
  for (const l of lines) {
    const ps = l.parts.sort((a, b) => a.x - b.x);
    let s = "";
    ps.forEach((p, k) => {
      if (k) {
        const a = ps[k - 1]!;
        const h = Math.max(a.h || DEFAULT_H, p.h || DEFAULT_H);
        const gap = p.x - (a.x + (a.w || 0));
        const spaced = /\s$/.test(a.str) || /^\s/.test(p.str);
        // kleine Lücke: Teile gehören zum selben Wort; sonst ein Leerzeichen (breite Lücken = Spalten, ebenfalls ein Leerzeichen)
        if (!spaced && gap > 0.12 * h) s += " ";
      }
      s += p.str.replace(/\s+/g, " ");
    });
    if (prev && prev.y - l.y > 1.7 * Math.max(prev.h, l.h)) out.push("");
    out.push(s.replace(/ {2,}/g, " ").trim());
    prev = l;
  }
  return out.join("\n");
}

/** Text mehrerer Seiten; zwischen den Seiten steht eine Leerzeile. */
export function pagesText(pages: readonly (readonly TextPart[])[]): string {
  return pages.map((p) => pageText(p)).filter((t) => t.trim()).join("\n\n");
}

/**
 * Erkannten Text (Texterkennung oder PDF) vor dem Auswerten aufräumen: einheitliche Zeilenenden, Seitenumbrüche als Leerzeile,
 * weiche Trennstriche, unsichtbare Zeichen und Symbolzeichen aus Icon-Schriften (Private-Use-Bereich, in PDFs von Webseiten häufig) weg, am Zeilenende getrennte Wörter („Zuberei-“ / „tung“) wieder verbinden, überflüssigen Leerraum entfernen.
 */
export function cleanScanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n\n")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff\ufffd\p{Co}]/gu, "")
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Unter dieser mittleren Sicherheit ist das Ergebnis der Texterkennung Zeichensalat. Gemessen (12.12.2026, Tesseract deutsch): Druckschrift
 * (Scan, Foto) 92–95, Fotos ohne Schrift 25–32, Handschrift 25.
 */
export const MIN_OCR_CONF = 40;

/** Hat die Texterkennung Text geliefert, der sich zu übernehmen lohnt (kein Zeichensalat aus Fotos oder Handschrift)? */
export function ocrUsable(r: { conf: number; text: string }): boolean {
  return r.conf >= MIN_OCR_CONF && /\p{L}{3,}/u.test(r.text);
}

/** "Seite 3" / "Seiten 3, 5 und 7" */
export function pagesLabel(pages: number[]): string {
  if (pages.length === 1) return `Seite ${pages[0]}`;
  return `Seiten ${pages.slice(0, -1).join(", ")} und ${pages[pages.length - 1]}`;
}
