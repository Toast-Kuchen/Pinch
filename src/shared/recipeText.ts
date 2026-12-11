/**
 * Automatische Rezeptstrukturierung aus Fließtext (OCR, PDF, Texteingabe).
 * Heuristisch, mehrsprachig (de/en/fr/it/es). Liefert einen bearbeitbaren Entwurf.
 */
import { detectLanguage } from "./lang.js";
import type { RecipeSource, RecipeTimes } from "./model.js";
import { parseIngredientLine, parseQuantityPrefix } from "./quantity.js";
import { normalizeText } from "./text.js";

export interface DraftIngredient {
  amount: number | null;
  amountMax?: number | null;
  unit: string | null;
  name: string;
  note?: string | undefined;
  group?: string;
  raw?: string;
}
export interface DraftStep {
  text: string;
  group?: string;
}
export interface RecipeDraft {
  title: string;
  description: string;
  language: string;
  servings: number | null;
  times: RecipeTimes;
  ingredients: DraftIngredient[];
  steps: DraftStep[];
  categories: string[];
  source: RecipeSource;
  warnings: string[];
  /** 0..1 – grobe Einschätzung, wie vollständig die Strukturierung gelang */
  confidence: number;
}

/** Bereinigt typische OCR-/PDF-Artefakte. */
export function cleanOcrText(input: string): string {
  let t = input.replace(/\r\n?/g, "\n").replace(/\f/g, "\n\n").replace(/ /g, " ");
  t = t.replace(/[ \t]+$/gm, "");
  // Silbentrennung am Zeilenende: "Back-\nofen" -> "Backofen"
  t = t.replace(/([a-zäöüß])-\n([a-zäöüß])/g, "$1$2");
  t = t.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'");
  t = t.replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

const ING_HEAD = /^(zutaten(liste)?|ingredients?|ingredienti|ingredientes|ingredienten|you will need|what you need)\b/;
const STEP_HEAD =
  /^(zubereitung(sschritte)?|anleitung|arbeitsschritte|ablauf|so wird.?s gemacht|so geht.?s|directions?|instructions?|method|preparation|steps|procedure|preparazione|procedimento|elaboracion|preparacion|methode)\b/;
const NOTE_HEAD = /^(tipp|tipps|hinweis(e)?|anmerkung(en)?|notes?|tips?|notizen|conseil|consigli|consejos)\b/;

type HeadKind = "ingredients" | "steps" | "notes" | null;

function headerKind(line: string): HeadKind {
  const n = normalizeText(line.replace(/[:：]\s*$/, ""));
  if (!n || n.length > 60) return null;
  const rest = (re: RegExp): string | null => {
    const m = re.exec(n);
    return m ? n.slice(m[0].length).trim() : null;
  };
  const ri = rest(ING_HEAD);
  if (ri !== null && ri.length <= 40 && !/\d{2,}/.test(ri.replace(/\b\d\b/g, ""))) return "ingredients";
  const rs = rest(STEP_HEAD);
  if (rs !== null && rs.length <= 30) return "steps";
  const rn = rest(NOTE_HEAD);
  if (rn !== null && rn.length <= 20) return "notes";
  return null;
}

/** "1 Std. 30 Min.", "45 min", "1h30", "2 hours" -> Minuten. */
export function parseDurationText(s: string): number | null {
  const t = s.toLowerCase();
  let total = 0;
  let found = false;
  const h = /(\d+(?:[.,]\d+)?)\s*(?:h\b|std\.?|stunden?|hours?|hrs?|heures?|ore|horas?)/.exec(t);
  if (h) {
    total += Math.round(Number((h[1] as string).replace(",", ".")) * 60);
    found = true;
  }
  const m = /(\d+)\s*(?:min\.?|minuten?|minutes?|mins?|minuti|minutos?|')/.exec(t);
  if (m) {
    total += Number(m[1]);
    found = true;
  }
  const hm = /\b(\d+)\s*h\s*(\d{1,2})\b/.exec(t);
  if (!found && hm) return Number(hm[1]) * 60 + Number(hm[2]);
  return found && total > 0 ? total : null;
}

const TIME_PATTERNS: { key: keyof RecipeTimes; re: RegExp }[] = [
  { key: "totalMinutes", re: /(gesamtzeit|gesamt|insgesamt|total\s*time|temps\s*total|tempo\s*totale|tiempo\s*total)\s*[:\-]?\s*([^|;\n]*)/i },
  { key: "restMinutes", re: /(ruhezeit|ruhen|kühlzeit|kuehlzeit|marinierzeit|rest(?:ing)?\s*time|chill(?:ing)?\s*time|temps\s*de\s*repos)\s*[:\-]?\s*([^|;\n]*)/i },
  { key: "cookMinutes", re: /(kochzeit|backzeit|garzeit|bratzeit|cook(?:ing)?\s*time|baking\s*time|bake\s*time|temps\s*de\s*cuisson|tempo\s*di\s*cottura|tiempo\s*de\s*cocci[oó]n)\s*[:\-]?\s*([^|;\n]*)/i },
  { key: "prepMinutes", re: /(arbeitszeit|zubereitungszeit|vorbereitungszeit|aktive\s*zeit|prep(?:aration)?\s*time|temps\s*de\s*pr[ée]paration|tempo\s*di\s*preparazione|tiempo\s*de\s*preparaci[oó]n)\s*[:\-]?\s*([^|;\n]*)/i },
];

const SERVINGS_RE = [
  /(?:^|\b)(?:für|fuer|portionen|personen|ergibt|menge|serves|servings?|yields?|makes|pour|porzioni|raciones|rinde|portions?)\s*[:.]?\s*(?:ca\.?\s*)?(\d{1,3})(?:\s*[-–]\s*\d{1,3})?\b/i,
  /\b(\d{1,3})\s*(?:portionen?|personen|servings?|portions?|pers\.?|porzioni|raciones|personnes)\b/i,
];

interface Meta {
  servings: number | null;
  times: RecipeTimes;
  isMeta: boolean;
}

function extractMeta(line: string): Meta {
  const meta: Meta = { servings: null, times: {}, isMeta: false };
  if (line.length > 140) return meta;
  for (const p of TIME_PATTERNS) {
    const m = p.re.exec(line);
    if (m) {
      const d = parseDurationText(m[2] ?? "");
      if (d !== null) {
        meta.times[p.key] = d;
        meta.isMeta = true;
      }
    }
  }
  // Zutatenzeilen ("2 Personen" kommt dort nicht vor) nicht fälschlich als Metadaten werten
  for (const re of SERVINGS_RE) {
    const m = re.exec(line);
    if (m && line.length < 80) {
      meta.servings = Number(m[1]);
      meta.isMeta = true;
      break;
    }
  }
  return meta;
}

const STEP_NUM_RE = /^\s*(?:(?:schritt|step|étape|etape|passo|paso)\s*)?(\d{1,2})\s*[.):]\s+(?=\S)/i;

function joinLines(lines: string[]): string {
  return lines.map((l) => l.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

/** Zerlegt einen Zubereitungstext in Schritte. */
export function splitSteps(lines: string[]): string[] {
  const steps: string[] = [];
  const numbered = lines.filter((l) => STEP_NUM_RE.test(l)).length;
  if (numbered >= 2) {
    let cur: string[] | null = null;
    for (const l of lines) {
      if (STEP_NUM_RE.test(l)) {
        if (cur) steps.push(joinLines(cur));
        cur = [l.replace(STEP_NUM_RE, "")];
      } else if (l.trim() && cur) cur.push(l);
    }
    if (cur) steps.push(joinLines(cur));
    return steps.filter(Boolean);
  }
  // Absätze
  const paras: string[][] = [[]];
  for (const l of lines) {
    if (!l.trim()) {
      if ((paras[paras.length - 1] as string[]).length) paras.push([]);
    } else (paras[paras.length - 1] as string[]).push(l);
  }
  const nonEmpty = paras.filter((p) => p.length);
  if (nonEmpty.length > 1) return nonEmpty.map(joinLines).filter(Boolean);
  // Ein Block: Satzende am Zeilenende = neuer Schritt
  const only = nonEmpty[0] ?? [];
  let cur: string[] = [];
  only.forEach((l, i) => {
    cur.push(l);
    const next = only[i + 1];
    const ends = /[.!?]\s*$/.test(l);
    if (ends && (next === undefined || /^[A-ZÄÖÜÉÈÀ0-9]/.test(next.trim()))) {
      steps.push(joinLines(cur));
      cur = [];
    }
  });
  if (cur.length) steps.push(joinLines(cur));
  return steps.filter(Boolean);
}

function looksLikeIngredient(line: string): boolean {
  const l = line.replace(/^[\s\-•*·▪●○□☐]+/, "");
  const q = parseQuantityPrefix(l);
  if (q.amount === null) return false;
  const words = l.split(/\s+/);
  return words.length <= 9 && !/[.!?]$/.test(l.trim()) && q.rest.length > 0;
}

/** Gehört die Zeile zur vorherigen Zutat (OCR-Zeilenumbruch mitten in einer Zutat)? */
function isContinuation(prevRaw: string, line: string): boolean {
  const unbalanced = (prevRaw.match(/\(/g)?.length ?? 0) > (prevRaw.match(/\)/g)?.length ?? 0);
  const prevOpen = /[,\-–]\s*$/.test(prevRaw) || /\b(und|oder|and|or|of|von|mit|with|bzw\.?)\s*$/i.test(prevRaw) || unbalanced;
  return prevOpen && /^[a-zäöü(]/.test(line);
}

function titleCaseIfShouting(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (letters.length > 3 && letters === letters.toUpperCase()) {
    return s.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  }
  return s;
}

export function parseRecipeText(
  input: string,
  opts: { sourceKind?: RecipeSource["kind"]; sourceUrl?: string; language?: string } = {},
): RecipeDraft {
  const text = cleanOcrText(input);
  const lines = text.split("\n");
  const warnings: string[] = [];

  let servings: number | null = null;
  const times: RecipeTimes = {};
  const pre: string[] = [];
  const ingLines: string[] = [];
  const stepLines: string[] = [];
  const noteLines: string[] = [];
  let section: "pre" | "ingredients" | "steps" | "notes" = "pre";
  let sawHeaders = false;
  const hasIngHeader = lines.some((l) => headerKind(l) === "ingredients");
  const hasStepHeader = lines.some((l) => headerKind(l) === "steps");

  for (const line of lines) {
    const kind = headerKind(line);
    if (kind) {
      sawHeaders = true;
      section = kind;
      // "Zutaten für 4 Personen" -> Portionen übernehmen
      const m = extractMeta(line);
      if (m.servings && servings === null) servings = m.servings;
      continue;
    }
    const meta = extractMeta(line);
    if (meta.isMeta && (section === "pre" || !looksLikeIngredient(line))) {
      if (meta.servings !== null && servings === null) servings = meta.servings;
      Object.assign(times, meta.times);
      continue;
    }
    if (section === "pre") {
      pre.push(line);
    } else if (section === "ingredients") ingLines.push(line);
    else if (section === "steps") stepLines.push(line);
    else noteLines.push(line);
  }

  // Fallback ohne Überschriften: Zeilen klassifizieren
  if (!hasIngHeader && !hasStepHeader) {
    const rest: string[] = [];
    const title = pre.find((l) => l.trim());
    for (const l of pre) {
      if (l === title) {
        rest.push(l);
        continue;
      }
      if (!l.trim()) {
        stepLines.push(l);
        continue;
      }
      if (looksLikeIngredient(l)) ingLines.push(l);
      else stepLines.push(l);
    }
    pre.length = 0;
    pre.push(...rest);
    if (ingLines.length) warnings.push("Keine Überschriften erkannt – Zutaten und Schritte wurden geschätzt.");
  } else if (hasIngHeader && !hasStepHeader && stepLines.length === 0) {
    // Nur Zutatenüberschrift: Nicht-Zutaten-Zeilen am Ende als Schritte werten
    const idx = ingLines.findIndex((l, i) => i > 0 && l.trim() && !looksLikeIngredient(l) && !/:\s*$/.test(l) && l.trim().split(/\s+/).length > 6);
    if (idx > 0) stepLines.push(...ingLines.splice(idx));
  }

  // Titel + Beschreibung
  const preNonEmpty = pre.filter((l) => l.trim());
  let title = preNonEmpty[0]?.trim() ?? "";
  title = title.replace(/^(rezept|recipe)\s*[:\-]\s*/i, "");
  title = titleCaseIfShouting(title);
  const descParts = preNonEmpty.slice(1);
  let description = joinLines(descParts);
  if (description.length > 600) description = description.slice(0, 600).trimEnd() + " …";

  // Zutaten
  const ingredients: DraftIngredient[] = [];
  let group: string | undefined;
  for (const raw of ingLines) {
    const l = raw.trim();
    if (!l) continue;
    const startsQty = parseQuantityPrefix(l.replace(/^[\s\-•*·▪●○□☐]+/, "")).amount !== null;
    if (!startsQty && (/:\s*$/.test(l) || /^für\s/i.test(l) || /^for\s+the\s/i.test(l)) && l.split(/\s+/).length <= 6) {
      group = l.replace(/[:：]\s*$/, "").trim();
      continue;
    }
    const prev = ingredients[ingredients.length - 1];
    if (prev && !startsQty && prev.raw && isContinuation(prev.raw, l)) {
      const p = parseIngredientLine(`${prev.raw} ${l}`);
      Object.assign(prev, { amount: p.amount, amountMax: p.amountMax, unit: p.unit, name: p.name, note: p.note, raw: p.raw });
      continue;
    }
    const p = parseIngredientLine(l);
    if (!p.name) continue;
    const di: DraftIngredient = { amount: p.amount, unit: p.unit, name: p.name, raw: p.raw };
    if (p.amountMax != null) di.amountMax = p.amountMax;
    if (p.note) di.note = p.note;
    if (group) di.group = group;
    ingredients.push(di);
  }

  // Schritte
  const steps: DraftStep[] = splitSteps(stepLines).map((t) => ({ text: t }));
  if (noteLines.length) {
    const n = joinLines(noteLines);
    if (n) description = description ? `${description}\n\n${n}` : n;
  }

  if (!title) warnings.push("Kein Titel erkannt.");
  if (ingredients.length === 0) warnings.push("Keine Zutaten erkannt.");
  if (steps.length === 0) warnings.push("Keine Zubereitungsschritte erkannt.");
  if (servings === null) warnings.push("Portionen nicht erkannt (Standard: 4).");

  const language =
    opts.language && opts.language !== "und"
      ? opts.language
      : detectLanguage([title, ...ingredients.map((i) => i.name), ...steps.map((s) => s.text)].join(" "));

  let confidence = 0.2;
  if (title) confidence += 0.2;
  if (ingredients.length >= 2) confidence += 0.3;
  if (steps.length >= 1) confidence += 0.2;
  if (sawHeaders) confidence += 0.1;

  return {
    title,
    description,
    language,
    servings,
    times,
    ingredients,
    steps,
    categories: [],
    source: { kind: opts.sourceKind ?? "text", ...(opts.sourceUrl ? { url: opts.sourceUrl } : {}) },
    warnings,
    confidence: Math.min(1, confidence),
  };
}
