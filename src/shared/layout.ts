/**
 * Spaltenerkennung für erkannten Text (Texterkennung mit Wortpositionen, PDF-Textebene). Rein, ohne DOM.
 *
 * Zweispaltige Seiten (links eine Zutatentabelle, rechts die Schritte) wurden bisher Zeile für Zeile gelesen: Beide Spalten
 * liefen ineinander ("Wasser 110% 10:32 Uhr Portionieren"). Hier werden die Wörter einer Seite nach Position geordnet:
 *   1. Geisterwörter entfernen (die Texterkennung liest manchmal dieselbe Stelle doppelt, übereinander),
 *   2. Zeilen bilden, die Seite an großen senkrechten Lücken in Bänder schneiden (Abschnitte),
 *   3. in jedem Band senkrechte Leerstreifen suchen, die von keinem Wort gekreuzt werden,
 *   4. jeden Streifen prüfen: Zellen einer Tabelle (Menge | Name | Temperatur) stehen auf gleicher Höhe und sind keine Spalten,
 *      eine Textspalte neben einer Tabelle hat dagegen eigene Zeilen,
 *   5. Bänder von oben nach unten, darin Spalten von links nach rechts lesen; Zeichensalat (Fotos, Logos, QR-Codes) fällt weg.
 * Findet sich weder eine Spalte noch Rauschen, ist das Ergebnis null (dann gilt der Text, den die Quelle selbst liefert).
 */

export interface LayoutWord {
  s: string;
  x0: number;
  x1: number;
  /** y wächst nach unten */
  y0: number;
  y1: number;
  /** Sicherheit der Erkennung 0–100 (nur Texterkennung) */
  conf?: number;
}

interface Row {
  yc: number;
  top: number;
  bottom: number;
  words: LayoutWord[];
}

interface Cut {
  x0: number;
  x1: number;
}

interface Band {
  rows: Row[];
  cuts: Cut[];
}

const median = (a: number[]): number => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] as number;
};

const conf = (w: LayoutWord): number => w.conf ?? 100;

/** Wörter nach der senkrechten Mitte zu Zeilen bündeln. */
function toRows(words: LayoutWord[], tol: number): Row[] {
  const sorted = [...words].sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
  const rows: Row[] = [];
  for (const w of sorted) {
    const yc = (w.y0 + w.y1) / 2;
    const r = rows[rows.length - 1];
    if (r && Math.abs(yc - r.yc) <= tol) {
      r.words.push(w);
      r.yc += (yc - r.yc) / r.words.length;
      r.top = Math.min(r.top, w.y0);
      r.bottom = Math.max(r.bottom, w.y1);
    } else rows.push({ yc, top: w.y0, bottom: w.y1, words: [w] });
  }
  return rows;
}

/**
 * Geisterwörter: Die Texterkennung liefert manchmal dieselbe Stelle ein zweites Mal, als schmale Wörter über einem sicher gelesenen
 * Wort ("Roggenanstellgut" mit "#099" darüber), und macht aus Unterstreichungen winzige Wörter ("nn", "j", ".").
 * Ein Wort, das zur Hälfte von einem sichereren überdeckt wird, fällt weg; bei knappem Unterschied gilt die längere Lesart.
 * Winzige unsichere Boxen (Höhe unter der halben Zeilenhöhe `u`, Sicherheit unter 35) fallen ebenfalls weg.
 */
function withoutGhosts(words: LayoutWord[], u: number): LayoutWord[] {
  const better = (v: LayoutWord, w: LayoutWord): boolean => {
    const d = conf(v) - conf(w);
    if (Math.abs(d) >= 20) return d > 0;
    if (v.s.length !== w.s.length) return v.s.length > w.s.length;
    return d > 0 || (d === 0 && v.x1 - v.x0 > w.x1 - w.x0);
  };
  return words.filter((w) => {
    if (conf(w) < 35 && w.y1 - w.y0 < 0.5 * u) return false;
    const ww = w.x1 - w.x0;
    const wh = w.y1 - w.y0;
    return !words.some((v) => {
      if (v === w) return false;
      const ox = Math.min(w.x1, v.x1) - Math.max(w.x0, v.x0);
      const oy = Math.min(w.y1, v.y1) - Math.max(w.y0, v.y0);
      if (ox < 0.45 * ww || oy < 0.5 * Math.min(wh, v.y1 - v.y0)) return false;
      return better(v, w);
    });
  });
}

/** Senkrechte Leerstreifen: Lücken in der Vereinigung aller Wortbreiten, mindestens `min` breit. */
function gaps(words: LayoutWord[], min: number): Cut[] {
  const iv = words.map((w) => [w.x0, w.x1] as const).sort((a, b) => a[0] - b[0]);
  const out: Cut[] = [];
  let end = iv[0]?.[1] ?? 0;
  for (const [a, b] of iv) {
    if (a - end >= min) out.push({ x0: end, x1: a });
    end = Math.max(end, b);
  }
  return out;
}

/**
 * Ist der Leerstreifen eine Spaltenlücke? Auf beiden Seiten müssen mindestens drei Zeilen stehen, und die Zeilen dürfen nicht
 * (fast alle) auf gleicher Höhe liegen: Dann wären es Zellen derselben Tabellenzeilen ("Salz | 20 °C | 2 %").
 */
function isColumnGap(words: LayoutWord[], gap: Cut, u: number): boolean {
  const lr = toRows(words.filter((w) => w.x1 <= gap.x0), 0.5 * u);
  const rr = toRows(words.filter((w) => w.x0 >= gap.x1), 0.5 * u);
  if (Math.min(lr.length, rr.length) < 3) return false;
  const [few, many] = lr.length <= rr.length ? [lr, rr] : [rr, lr];
  const aligned = few.filter((a) => many.some((b) => Math.abs(a.yc - b.yc) <= 0.5 * u)).length;
  return aligned / few.length <= 0.75;
}

const wordsOf = (rows: Row[]): LayoutWord[] => rows.flatMap((r) => r.words);
const mid = (w: LayoutWord): number => (w.x0 + w.x1) / 2;

/**
 * Bänder: große senkrechte Lücken zwischen den Zeilen trennen Abschnitte. Läuft nach einer Spaltenlücke nur die rechte Spalte weiter
 * (Schritte unter dem Ende der Zutatentabelle), gehört das Stück noch zum Band davor. Erst danach werden die Spaltenlücken geprüft.
 */
function makeBands(rows: Row[], u: number): Band[] {
  const raw: Row[][] = [];
  for (const r of rows) {
    const b = raw[raw.length - 1];
    const last = b?.[b.length - 1];
    if (b && last && r.top - last.bottom <= 3 * u) b.push(r);
    else raw.push([r]);
  }
  const merged: Row[][] = [];
  for (const rs of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.length >= 2 && (rs[0] as Row).top - (prev[prev.length - 1] as Row).bottom <= 6 * u) {
      const pw = wordsOf(prev);
      const rw = wordsOf(rs);
      const open = gaps(pw, 2.5 * u).some((g) => rw.every((w) => w.x0 >= g.x1) && pw.some((w) => w.x1 <= g.x0) && pw.some((w) => w.x0 >= g.x1));
      if (open) {
        prev.push(...rs);
        continue;
      }
    }
    merged.push(rs);
  }
  return merged.map((rs) => {
    const ws = wordsOf(rs);
    return { rows: rs, cuts: gaps(ws, 2.5 * u).filter((g) => isColumnGap(ws, g, u)) };
  });
}

/**
 * Eine Zeile in Abschnitte (Lücken ab 2 Zeilenhöhen) teilen und Zeichensalat aus Fotos, Logos und QR-Codes weglassen: Abschnitte mit
 * mittlerer Sicherheit unter 50, und Abschnitte nur aus kurzen Wörtern ("Ve", "X ES SA") unter 75. Abschnitte mit einer Zahl ab zwei
 * Ziffern ("9,89") und sehr lange Wörter bleiben.
 */
function cleanRow(r: Row, u: number): { words: LayoutWord[]; dropped: number } {
  const ws = [...r.words].sort((a, b) => a.x0 - b.x0);
  const segs: LayoutWord[][] = [];
  for (const w of ws) {
    const s = segs[segs.length - 1];
    const last = s?.[s.length - 1];
    if (s && last && w.x0 - last.x1 < 2 * u) s.push(w);
    else segs.push([w]);
  }
  const keep: LayoutWord[] = [];
  let dropped = 0;
  for (const s of segs) {
    const chars = s.reduce((n, w) => n + w.s.length, 0) || 1;
    const mean = s.reduce((n, w) => n + conf(w) * w.s.length, 0) / chars;
    const evidence = s.some((w) => /\d\D*\d/.test(w.s) || /\p{L}{8,}/u.test(w.s));
    const short = s.every((w) => !/\d/.test(w.s) && !/\p{L}{4,}/u.test(w.s));
    if (!evidence && (mean < 50 || (short && mean < 75))) dropped += s.length;
    else keep.push(...s);
  }
  return { words: keep, dropped };
}

function bandText(band: Band, u: number, pitch: number): string[][] {
  const words = wordsOf(band.rows);
  const edges = [-Infinity, ...band.cuts.map((g) => (g.x0 + g.x1) / 2), Infinity];
  const columns: string[][] = [];
  for (let k = 0; k < edges.length - 1; k++) {
    const lo = edges[k] as number;
    const hi = edges[k + 1] as number;
    const rows = toRows(words.filter((w) => mid(w) >= lo && mid(w) < hi), 0.6 * u);
    const lines: string[] = [];
    let prev: Row | null = null;
    for (const r of rows) {
      const line = [...r.words]
        .sort((a, b) => a.x0 - b.x0)
        .map((w) => w.s.trim())
        .filter(Boolean)
        .join(" ");
      // Zeilen aus ein oder zwei Zeichen ("SS", "x", "|") sind Reste von Zeichensalat
      if (line.replace(/\s/g, "").length <= 2) continue;
      if (prev && r.yc - prev.yc > 1.5 * pitch) lines.push("");
      lines.push(line);
      prev = r;
    }
    if (lines.length) columns.push(lines);
  }
  return columns;
}

export interface LayoutResult {
  text: string;
  /** Zahl der gefundenen Spaltenlücken */
  columns: number;
  /** Zahl der entfernten Rausch- und Geisterwörter */
  noise: number;
}

/**
 * Setzt die Wörter einer Seite zu Text zusammen (Bänder oben nach unten, Spalten links nach rechts).
 * Gibt null zurück, wenn die Seite einspaltig ist und kein Rauschen enthält: Dann ist der Text der Quelle (Tesseract, pdf.js) schon richtig.
 */
export function layoutText(input: readonly LayoutWord[]): LayoutResult | null {
  const all = input.filter((w) => w && typeof w.s === "string" && w.s.trim() && w.x1 > w.x0 && w.y1 > w.y0);
  if (all.length < 12) return null;
  const sure = all.filter((w) => conf(w) >= 50);
  const u = median((sure.length >= 8 ? sure : all).map((w) => w.y1 - w.y0));
  if (u <= 0) return null;

  // 1. Geisterwörter, 2. Zeichensalat (Zeile für Zeile, in Abschnitten), erst danach Bänder und Spalten
  const ghostFree = withoutGhosts(all, u);
  const words: LayoutWord[] = [];
  for (const r of toRows(ghostFree, 0.6 * u)) words.push(...cleanRow(r, u).words);
  const noise = all.length - words.length;

  const rows = toRows(words, 0.6 * u);
  const pitch = median(rows.slice(1).map((r, i) => r.yc - (rows[i] as Row).yc).filter((p) => p > 0)) || 2 * u;
  const bands = makeBands(rows, u);

  const out: string[] = [];
  let columns = 0;
  for (const band of bands) {
    columns += band.cuts.length;
    for (const c of bandText(band, u, pitch)) {
      if (out.length) out.push("");
      out.push(...c);
    }
  }
  if (!columns && noise < 8) return null;
  return { text: out.join("\n"), columns, noise };
}
