/**
 * Mengen und Zutatenzeilen: Parser und Formatierer.
 */
import type { Ingredient } from "./model.js";
import { lookupUnit, unitLabel } from "./units.js";

const VULGAR: Record<string, number> = {
  "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅕": 0.2, "⅖": 0.4, "⅗": 0.6,
  "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
};
const VULGAR_CLASS = "½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞";

// Reihenfolge wichtig: gemischter Bruch vor Bruch vor Dezimalzahl vor Ganzzahl
const NUM_SRC =
  `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+\\s*[${VULGAR_CLASS}]|\\d+[.,]\\d+|\\d+|[${VULGAR_CLASS}])`;
const RANGE_SEP = "(?:\\s*(?:-|–|—|bis|to|or|oder)\\s*)";
// Nach der Zahl darf weder ein Buchstabe noch eine weitere Ziffer folgen, auch nicht hinter Komma oder Punkt: sonst fiele "9,8g" auf "9" zurück
const QTY_RE = new RegExp(`^(${NUM_SRC})(?:${RANGE_SEP}(${NUM_SRC}))?(?![\\p{L}\\d]|[.,]\\d)`, "u");
const QTY_GLUED_RE = new RegExp(`^(${NUM_SRC})(?:${RANGE_SEP}(${NUM_SRC}))?(?=[\\p{L}])`, "u");

/** Wandelt "1 1/2", "1½", "1,5", "½" in eine Zahl. */
export function parseNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(s);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  m = new RegExp(`^(\\d+)\\s*([${VULGAR_CLASS}])$`).exec(s);
  if (m) return Number(m[1]) + (VULGAR[m[2] as string] ?? 0);
  if (s.length === 1 && VULGAR[s] !== undefined) return VULGAR[s] as number;
  if (/^\d+([.,]\d+)?$/.test(s)) return Number(s.replace(",", "."));
  return null;
}

const APPROX_RE = /^(?:ca\.?|circa|etwa|ungefähr|about|approx\.?|approximately|~)\s*/i;

export interface QuantityPrefix {
  amount: number | null;
  amountMax: number | null;
  rest: string;
  approx: boolean;
}

/** Liest eine Mengenangabe am Zeilenanfang. */
export function parseQuantityPrefix(line: string): QuantityPrefix {
  let s = line.trim();
  let approx = false;
  const am = APPROX_RE.exec(s);
  if (am) {
    approx = true;
    s = s.slice(am[0].length);
  }
  const m = QTY_RE.exec(s) ?? QTY_GLUED_RE.exec(s);
  if (!m) return { amount: null, amountMax: null, rest: line.trim(), approx: false };
  const a = parseNumber(m[1] as string);
  const b = m[2] ? parseNumber(m[2]) : null;
  if (a === null) return { amount: null, amountMax: null, rest: line.trim(), approx: false };
  const rest = s.slice(m[0].length).trim();
  const lo = b !== null && b < a ? b : a;
  const hi = b !== null && b !== a ? Math.max(a, b) : null;
  return { amount: lo, amountMax: hi, rest, approx };
}

const WORD_ONE = /^(ein|eine|einen|einem|einer|a|an|one)\s+/i;
const BULLET_RE = /^[\s\-•*·▪●○□☐✓✔–—]+/;

export type ParsedIngredient = Omit<Ingredient, "id"> & { raw: string };

/** Zerlegt eine einzelne Zutatenzeile in Menge, Einheit, Name und Hinweis. */
export function parseIngredientLine(rawLine: string): ParsedIngredient {
  const raw = rawLine.trim();
  let s = raw.replace(BULLET_RE, "").trim();
  let note = "";

  // "1 (400 g) Dose Tomaten" -> Klammer als Hinweis
  const q0 = parseQuantityPrefix(s);
  let amount = q0.amount;
  let amountMax = q0.amountMax;
  s = q0.rest;
  if (q0.approx) note = "ca.";

  if (amount === null) {
    // "eine Prise Salz", "a pinch of salt"
    const w = WORD_ONE.exec(s);
    if (w) {
      const after = s.slice(w[0].length);
      const firstWord = after.split(/\s+/)[0] ?? "";
      if (lookupUnit(firstWord)) {
        amount = 1;
        s = after;
      }
    }
  }

  let unit: string | null = null;
  if (amount !== null) {
    const par = /^\(([^)]*)\)\s*/.exec(s);
    if (par) {
      note = [note, par[1]].filter(Boolean).join(" ").trim();
      s = s.slice(par[0].length);
    }
    const twoWords = /^(fl\.?\s*oz\.?)\s+/i.exec(s);
    if (twoWords) {
      unit = "floz";
      s = s.slice(twoWords[0].length);
    } else {
      const m = /^([\p{L}.]+)(?=\s|$|,)/u.exec(s);
      if (m) {
        const def = lookupUnit(m[1]);
        if (def) {
          unit = def.key;
          s = s.slice(m[0].length).trim();
        }
      }
    }
    s = s.replace(/^(of|von|vom|aus|an)\s+/i, "").trim();
  }

  // Zutatentabellen von Backblogs: "Wasser 50°C 17%" (Temperatur der Zutat, Bäckerprozent): Temperatur wird Hinweis, Prozent entfällt
  const temp = /^(.*?)\s+(\d{1,3})\s*°\s*C\b(?:\s+\d+(?:[.,]\d+)?\s*%?)?\s*$/i.exec(s);
  let tempNote = "";
  if (temp && temp[1]) {
    s = temp[1].trim();
    tempNote = `${temp[2]} °C`;
  }

  // "Olivenöl - von guter, mild-fruchtiger Qualität": Text hinter einem Gedankenstrich mit Leerzeichen ist ein Hinweis
  if (amount !== null || unit) {
    const dash = /\s[-–—]\s/.exec(s);
    if (dash && dash.index > 0) {
      note = [note, s.slice(dash.index + dash[0].length).trim()].filter(Boolean).join(", ");
      s = s.slice(0, dash.index).trim();
    }
  }

  // Name / Hinweis trennen: nur bei vorhandener Menge am ersten Komma
  let name = s;
  if (amount !== null || unit) {
    const idx = s.indexOf(",");
    if (idx > 0) {
      name = s.slice(0, idx).trim();
      note = [note, s.slice(idx + 1).trim()].filter(Boolean).join(", ");
    }
  }
  const trailing = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(name);
  if (trailing && trailing[1]) {
    name = trailing[1].trim();
    note = [note, trailing[2]].filter(Boolean).join(", ");
  }
  if (!name) name = raw.replace(BULLET_RE, "").trim();
  if (tempNote) note = [note, tempNote].filter(Boolean).join(", ");

  const out: ParsedIngredient = { raw, amount, unit, name };
  if (amountMax !== null) out.amountMax = amountMax;
  if (note) out.note = note;
  return out;
}

const FRACTIONS: { v: number; s: string }[] = [
  { v: 1 / 8, s: "⅛" }, { v: 1 / 4, s: "¼" }, { v: 1 / 3, s: "⅓" }, { v: 3 / 8, s: "⅜" },
  { v: 1 / 2, s: "½" }, { v: 5 / 8, s: "⅝" }, { v: 2 / 3, s: "⅔" }, { v: 3 / 4, s: "¾" }, { v: 7 / 8, s: "⅞" },
];

/** Formatiert eine Menge für die Anzeige (Brüche, deutsches Komma). */
export function formatAmount(n: number, locale: "de" | "en" = "de"): string {
  if (!Number.isFinite(n)) return "";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const whole = Math.floor(abs + 1e-9);
  const frac = abs - whole;
  if (abs < 20) {
    if (frac < 0.03) return sign + String(whole);
    if (frac > 0.97) return sign + String(whole + 1);
    for (const f of FRACTIONS) {
      if (Math.abs(frac - f.v) < 0.03) return sign + (whole > 0 ? `${whole} ${f.s}` : f.s);
    }
  }
  let txt: string;
  if (abs >= 100) txt = String(Math.round(abs));
  else if (abs >= 10) txt = String(Math.round(abs * 10) / 10);
  else txt = String(Math.round(abs * 100) / 100);
  if (locale === "de") txt = txt.replace(".", ",");
  return sign + txt;
}

export interface QuantityLike {
  amount: number | null;
  amountMax?: number | null;
  unit: string | null;
}

/** "1 ½ kg", "2–3 EL", "" (ohne Menge). */
export function formatQuantity(q: QuantityLike, locale: "de" | "en" = "de"): string {
  if (q.amount === null) return q.unit ? unitLabel(q.unit, null) : "";
  const max = q.amountMax ?? null;
  const num =
    max !== null && max !== q.amount
      ? `${formatAmount(q.amount, locale)}–${formatAmount(max, locale)}`
      : formatAmount(q.amount, locale);
  const u = unitLabel(q.unit, max ?? q.amount);
  return u ? `${num} ${u}` : num;
}
