/**
 * Kleiner PDF-Schreiber nur für Text (reine Funktion, keine Abhängigkeit).
 *
 * Wozu: In einer auf dem iPhone-Startbildschirm installierten Web-App tut `window.print()` nichts. Pinch erzeugt
 * deshalb selbst ein PDF und reicht es an das Teilen-Menü des Telefons weiter (dort steht „Drucken“).
 *
 * Umfang: A4, die beiden Standardschriften Helvetica und Helvetica-Bold (in jedem PDF-Leser eingebaut, nichts wird
 * eingebettet), Kodierung WinAnsi (deutsche Umlaute, ß, typografische Anführungszeichen, Gedankenstrich …),
 * Zeilenumbruch nach echten Schriftbreiten, Seitenumbruch, Fußzeile mit Seitenzahl. Keine Bilder.
 * Zeichen außerhalb von WinAnsi werden ersetzt (Brüche wie ⅓ → 1/3), Emojis entfallen, sonst „?“.
 */

export type PdfBlock =
  /** Rezepttitel (groß, fett) */
  | { kind: "title"; text: string }
  /** kleine graue Zeile (Portionen, Zeiten) */
  | { kind: "meta"; text: string }
  /** Überschrift: Ebene 1 = Abschnitt („Zutaten“), Ebene 2 = Zwischenüberschrift („Für den Teig“) */
  | { kind: "heading"; text: string; level: 1 | 2 }
  /** Fließtext; „\n“ beginnt eine neue Zeile */
  | { kind: "paragraph"; text: string }
  /** Zutat: Menge links (fett, gemeinsame Spalte), Name rechts */
  | { kind: "item"; label: string; text: string }
  /** Nummerierter Schritt */
  | { kind: "step"; no: number; text: string }
  /** kleine graue Zeile am Ende (Quelle) */
  | { kind: "small"; text: string }
  | { kind: "space"; pt: number }
  /** dünne Trennlinie (Eintrag ohne Abschnitt nach einem Abschnitt) */
  | { kind: "rule" };

export interface PdfOptions {
  /** Dokumenttitel (Eigenschaften des PDFs, Dateiname im Teilen-Menü) */
  title: string;
  /** Links in der Fußzeile, z. B. „Pinch“ */
  footer?: string;
}

type Font = "regular" | "bold";

// Zeichenbreiten (1/1000 Schriftgröße) der WinAnsi-Codes 32 bis 255, aus den Adobe-Metriken der Standardschriften.
const W_REGULAR = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500";
const W_BOLD = "278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556";
const WIDTHS: Record<Font, number[]> = {
  regular: W_REGULAR.split(",").map(Number),
  bold: W_BOLD.split(",").map(Number),
};

/** Zeichen aus dem Bereich 0x80 bis 0x9F von WinAnsi (cp1252) */
const WIN_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b,
  "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99,
  "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** Ersatz für Zeichen, die WinAnsi nicht kennt (als Text, der danach weiter kodiert wird) */
const REPLACE: Record<string, string> = {
  "⅓": "1/3", "⅔": "2/3", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5", "⅙": "1/6", "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
  "⁄": "/", "∕": "/", "−": "-", "‐": "-", "‑": "-", "‒": "–", "―": "—", "′": "'", "″": '"', "→": "->", "←": "<-", "℃": "°C", "℉": "°F",
  "≈": "~", "≤": "<=", "≥": ">=", "✓": "", "✔": "", "★": "", "☆": "", "\t": " ", " ": " ", " ": " ", " ": " ", " ": " ",
  "​": "", "‌": "", "‍": "", "️": "", "­": "",
};

/**
 * Wandelt Text in einen „WinAnsi-String“: jedes Zeichen ist ein Byte (Code 0 bis 255).
 * Zeilenumbrüche („\n“) bleiben erhalten, andere Steuerzeichen entfallen.
 */
export function toWinAnsi(text: string): string {
  let out = "";
  for (const ch0 of text.normalize("NFC")) {
    if (ch0 === "\n") { out += "\n"; continue; }
    if (ch0 === "\r") continue;
    const rep = REPLACE[ch0];
    if (rep !== undefined) { out += rep === ch0 ? ch0 : toWinAnsi(rep); continue; }
    out += oneChar(ch0);
  }
  return out;
}

function oneChar(ch: string): string {
  const c = ch.codePointAt(0) ?? 0;
  if (c < 32 || c === 127) return "";
  if (c < 127 || (c >= 160 && c <= 255)) return ch;
  const extra = WIN_EXTRA[ch];
  if (extra !== undefined) return String.fromCharCode(extra);
  // Buchstabe mit Akzent, den WinAnsi nicht kennt (ő, ł …): Akzent weglassen
  const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (base !== ch && base.length > 0 && base.length <= 2) {
    let r = "";
    for (const b of base) {
      const bc = b.codePointAt(0) ?? 0;
      r += bc >= 32 && bc < 127 ? b : "";
    }
    if (r) return r;
  }
  // Emojis und Symbole: weglassen; alles andere: Fragezeichen
  if (c >= 0x1f000 || (c >= 0x2190 && c <= 0x2bff) || (c >= 0x2600 && c <= 0x27bf)) return "";
  return "?";
}

function charWidth(code: number, font: Font): number {
  if (code < 32) return 0;
  const w = WIDTHS[font][code - 32];
  return w === undefined || w === 0 ? 556 : w;
}

/** Breite eines WinAnsi-Strings in Punkt */
export function textWidth(winAnsi: string, font: Font, size: number): number {
  let sum = 0;
  for (let i = 0; i < winAnsi.length; i++) sum += charWidth(winAnsi.charCodeAt(i), font);
  return (sum * size) / 1000;
}

/** Bricht Text (beliebige Zeichen) in Zeilen höchstens `maxWidth` Punkt breit; sehr lange Wörter werden zerlegt. Ergebnis: WinAnsi-Strings. */
export function wrapText(text: string, font: Font, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of toWinAnsi(text).split("\n")) {
    const words = para.split(" ").filter((w) => w.length > 0);
    if (words.length === 0) { lines.push(""); continue; }
    let cur = "";
    for (let word of words) {
      // zu langes einzelnes Wort zerlegen
      while (textWidth(word, font, size) > maxWidth) {
        if (cur) { lines.push(cur); cur = ""; }
        let n = 1;
        while (n < word.length && textWidth(word.slice(0, n + 1), font, size) <= maxWidth) n++;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      if (!word) continue;
      const next = cur ? `${cur} ${word}` : word;
      if (cur && textWidth(next, font, size) > maxWidth) {
        lines.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

// ---- Seitenaufbau ----

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 60;
const MARGIN_BOTTOM = 64;
const BODY = 11;
const LEADING = 15;

const hex = (s: string): string => {
  let o = "";
  for (let i = 0; i < s.length; i++) o += s.charCodeAt(i).toString(16).padStart(2, "0");
  return o;
};
const n2 = (n: number): string => (Math.round(n * 100) / 100).toString();

interface PageOps {
  ops: string[];
}

class Layout {
  pages: PageOps[] = [{ ops: [] }];
  /** Abstand der aktuellen Zeile von der Oberkante der Seite */
  y = MARGIN_TOP;
  constructor(readonly itemCol: number) {}

  get page(): PageOps {
    return this.pages[this.pages.length - 1] as PageOps;
  }
  get bottom(): number {
    return PAGE_H - MARGIN_BOTTOM;
  }
  newPage(): void {
    this.pages.push({ ops: [] });
    this.y = MARGIN_TOP;
  }
  /** Stellt sicher, dass noch `h` Punkt auf die Seite passen, sonst neue Seite */
  need(h: number): void {
    if (this.y + h > this.bottom && this.y > MARGIN_TOP) this.newPage();
  }
  text(s: string, x: number, font: Font, size: number, grey = false): void {
    if (!s) return;
    const f = font === "bold" ? "F2" : "F1";
    this.page.ops.push(`BT /${f} ${n2(size)} Tf ${grey ? "0.38 g" : "0 g"} ${n2(x)} ${n2(PAGE_H - this.y)} Td <${hex(s)}> Tj ET`);
  }
  line(x1: number, x2: number, yTop: number, width = 0.6): void {
    this.page.ops.push(`0.75 G ${n2(width)} w ${n2(x1)} ${n2(PAGE_H - yTop)} m ${n2(x2)} ${n2(PAGE_H - yTop)} l S`);
  }
}

const CONTENT_W = PAGE_W - 2 * MARGIN_X;

function layout(blocks: readonly PdfBlock[]): Layout {
  // Gemeinsame Mengenspalte für alle Zutaten (nicht breiter als 130 Punkt)
  let col = 0;
  for (const b of blocks) if (b.kind === "item") col = Math.max(col, textWidth(toWinAnsi(b.label).replace(/\n/g, " "), "bold", BODY));
  col = Math.min(Math.ceil(col), 130);
  const L = new Layout(col);

  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi] as PdfBlock;
    switch (b.kind) {
      case "space":
        L.y += b.pt;
        break;
      case "rule":
        L.need(24);
        L.y += 8;
        L.line(MARGIN_X, PAGE_W - MARGIN_X, L.y, 0.8);
        L.y += 10;
        break;
      case "title": {
        const lines = wrapText(b.text, "bold", 20, CONTENT_W);
        L.need(lines.length * 25 + 10);
        for (const ln of lines) { L.y += 22; L.text(ln, MARGIN_X, "bold", 20); L.y += 3; }
        L.y += 4;
        break;
      }
      case "meta":
      case "small": {
        const size = b.kind === "meta" ? 10 : 9;
        const lines = wrapText(b.text, "regular", size, CONTENT_W);
        for (const ln of lines) { L.need(14); L.y += size + 3; L.text(ln, MARGIN_X, "regular", size, true); L.y += 2; }
        break;
      }
      case "heading": {
        const size = b.level === 1 ? 14 : 11.5;
        const before = b.level === 1 ? 18 : 10;
        L.need(before + size + 8 + LEADING * 2); // eine Überschrift steht nie allein am Seitenende
        L.y += before + size;
        const lines = wrapText(b.text, "bold", size, CONTENT_W);
        lines.forEach((ln, i) => { if (i > 0) L.y += size + 3; L.text(ln, MARGIN_X, "bold", size); });
        if (b.level === 1) { L.line(MARGIN_X, PAGE_W - MARGIN_X, L.y + 4); L.y += 12; } else L.y += 5;
        break;
      }
      case "paragraph": {
        for (const ln of wrapText(b.text, "regular", BODY, CONTENT_W)) {
          L.need(LEADING);
          L.y += LEADING;
          L.text(ln, MARGIN_X, "regular", BODY);
        }
        L.y += 4;
        break;
      }
      case "item": {
        const x2 = MARGIN_X + L.itemCol + (L.itemCol > 0 ? 12 : 0);
        const lines = wrapText(b.text, "regular", BODY, PAGE_W - MARGIN_X - x2);
        const lab = wrapText(b.label, "bold", BODY, Math.max(L.itemCol, 40));
        const rows = Math.max(lines.length, lab.length, 1);
        L.need(rows * LEADING);
        for (let i = 0; i < rows; i++) {
          L.y += LEADING;
          if (lab[i]) L.text(lab[i] as string, MARGIN_X, "bold", BODY);
          if (lines[i]) L.text(lines[i] as string, x2, "regular", BODY);
        }
        L.y += 3;
        break;
      }
      case "step": {
        const x2 = MARGIN_X + 26;
        const lines = wrapText(b.text, "regular", BODY, PAGE_W - MARGIN_X - x2);
        L.need(Math.min(lines.length, 2) * LEADING);
        lines.forEach((ln, i) => {
          L.need(LEADING);
          L.y += LEADING;
          if (i === 0) L.text(`${b.no}.`, MARGIN_X, "bold", BODY);
          L.text(ln, x2, "regular", BODY);
        });
        L.y += 7;
        break;
      }
    }
  }
  return L;
}

/** Baut das PDF (ASCII-Bytes) */
export function buildPdf(blocks: readonly PdfBlock[], opts: PdfOptions): Uint8Array {
  const L = layout(blocks);
  const total = L.pages.length;

  // Fußzeile: links Name, rechts Seitenzahl
  const footer = toWinAnsi(opts.footer ?? "");
  L.pages.forEach((p, i) => {
    const y = 36; // Abstand vom unteren Rand
    const num = toWinAnsi(`Seite ${i + 1} von ${total}`);
    if (footer) p.ops.push(`BT /F1 8 Tf 0.38 g ${n2(MARGIN_X)} ${n2(y)} Td <${hex(footer)}> Tj ET`);
    p.ops.push(`BT /F1 8 Tf 0.38 g ${n2(PAGE_W - MARGIN_X - textWidth(num, "regular", 8))} ${n2(y)} Td <${hex(num)}> Tj ET`);
  });

  const objs: string[] = [];
  const add = (body: string): number => objs.push(body);
  add("<< /Type /Catalog /Pages 2 0 R >>"); // 1
  add(`<< /Type /Pages /Kids [${L.pages.map((_, i) => `${6 + 2 * i} 0 R`).join(" ")}] /Count ${total} >>`); // 2
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4
  // Titel als UTF-16BE mit Byteordermarke (ASCII-Hex)
  let t16 = "feff";
  for (const ch of opts.title) {
    const cp = ch.codePointAt(0) ?? 63;
    if (cp > 0xffff) {
      const v = cp - 0x10000;
      t16 += (0xd800 + (v >> 10)).toString(16).padStart(4, "0") + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, "0");
    } else t16 += cp.toString(16).padStart(4, "0");
  }
  add(`<< /Title <${t16}> /Creator (Pinch) /Producer (Pinch) >>`); // 5
  L.pages.forEach((p, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`);
    const stream = p.ops.join("\n");
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
