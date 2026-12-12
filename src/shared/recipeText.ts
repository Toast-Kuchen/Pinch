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
const NUTRI_HEAD = /^(n(?:ae|a)hrwerte|n(?:ae|a)hrwertangaben|nutrition(?:al)?(?: facts| information| info)?|valori nutrizionali|valeurs nutritives)\b/;
/** Ende des Rezepts auf Webseiten: Kommentare, Werbung, Fußzeile (auf normalisiertem Text, ohne Umlaute). */
const END_HEAD =
  /^(was meinst du|\d+ kommentare?|kommentare?|kommentar (schreiben|hinterlassen|abgeben)|dein kommentar|hinterlasse (uns )?(einen|ein) kommentar|rezept bewertung|auch interessant|beliebteste rezepte|a(?:e)?hnliche rezepte|das (?:konnte|koennte) dir auch gefallen|mehr rezepte|beitrag teilen|impressum|datenschutz(?:erklarung)?|hat dir (?:mein|das|dieses) rezept gefallen|related recipes|you might also like|leave a (?:comment|reply)|comments?|share this|all rights reserved)\b/;

type HeadKind = "ingredients" | "steps" | "notes" | "nutrition" | "end" | null;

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
  const rnu = rest(NUTRI_HEAD);
  if (rnu !== null && rnu.length <= 30) return "nutrition";
  if (END_HEAD.test(n)) return "end";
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

/** Mengen- und Zeiteinheiten nach einer Zahl: "für 500 g Pasta" nennt keine Portionen. */
const NOT_SERVINGS = "(?!\\s*(?:g|kg|mg|ml|l|cl|dl|el|tl|cm|mm|min|minuten?|std|stunden?|h|%|°|grad)(?![\\p{L}]))";
const SERVINGS_RE = [
  new RegExp(
    "(?:^|\\b)(?:für|fuer|portionen|personen|ergibt|menge|serves|servings?|yields?|makes|pour|porzioni|raciones|rinde|portions?)\\s*[:.]?\\s*(?:ca\\.?\\s*)?(\\d{1,3})(?:\\s*[-–]\\s*\\d{1,3})?\\b" + NOT_SERVINGS,
    "iu",
  ),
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

/** Zeilen, die auf Webseiten um das Rezept herum stehen und kein Inhalt sind. */
const NOISE_LINE =
  /^(\d+ bewertungen?|bewertungen?|sterne anklicken.*|rezept ausdrucken|rezept drucken|ausdrucken|drucken|display bleibt an|bildschirm bleibt an|zum rezept( springen)?|rezept speichern|print recipe|jump to recipe|save recipe)$/;
/** Bewertungs- und Druckzeilen oberhalb der Rezeptkarte: Ankerpunkte, um den Titel zu finden. */
const CARD_ANCHOR = /^(\d+ bewertungen?|sterne anklicken.*|rezept ausdrucken|rezept drucken|print recipe|jump to recipe)$/;
const BREADCRUMB = /^(startseite|home|start|rezepte|recipes)\s*[\/›»>|]/i;

function isShouting(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, "");
  return letters.length > 3 && letters === letters.toUpperCase();
}

/**
 * "DU BENÖTIGST EINEN MULTI-ZERKLEINERER" -> "Du benötigst einen Multi-Zerkleinerer". Welche Wörter Hauptwörter sind, ist nicht bekannt:
 * Der Satzanfang, das letzte Wort und Wörter mit Bindestrich bekommen einen Großbuchstaben (passt für "Du benötigst …", "Nährwerte pro Portion").
 */
function sentenceCase(s: string): string {
  const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);
  const words = s.trim().toLowerCase().split(/\s+/);
  return words
    .map((w, i) => (i === 0 || i === words.length - 1 || w.includes("-") ? w.split("-").map(cap).join("-") : w))
    .join(" ");
}

/** Wie viele Zutatenzeilen (mit Menge) folgen auf die Überschrift, bis die nächste Überschrift kommt? */
function quantityScore(lines: string[], from: number): number {
  let n = 0;
  for (let j = from + 1; j < lines.length && j <= from + 80; j++) {
    const l = lines[j] as string;
    if (l.trim() && headerKind(l) !== null) break;
    if (looksLikeIngredient(l.trim())) {
      // Zeichensalat aus einer Texterkennung ("4 N A …") ist keine Zutat: eine Einheit oder ein Wort mit drei Buchstaben muss dabei sein
      const p = parseIngredientLine(l.trim());
      if (p.unit || /\p{L}{3,}/u.test(p.name)) n++;
    }
  }
  return n;
}

/** Kopfzeile mit mehreren Angaben ("ZUBEREITUNG  ZEIT GESAMT  PORTIONEN"): Schlüssel der Reihe nach. */
const LABEL_KEYS: [RegExp, keyof RecipeTimes | "servings"][] = [
  [/zeit gesamt|gesamtzeit|gesamte zeit|insgesamt|gesamt/, "totalMinutes"],
  [/zubereitungszeit|zubereitung|arbeitszeit|vorbereitungszeit|vorbereitung/, "prepMinutes"],
  [/kochzeit|backzeit|garzeit|bratzeit/, "cookMinutes"],
  [/ruhezeit|kuhlzeit|ruhen/, "restMinutes"],
  [/portionen|portion|personen|ergibt|menge/, "servings"],
];
const LABEL_RE = /zeit gesamt|gesamtzeit|gesamte zeit|insgesamt|gesamt|zubereitungszeit|zubereitung|arbeitszeit|vorbereitungszeit|vorbereitung|kochzeit|backzeit|garzeit|bratzeit|ruhezeit|kuhlzeit|ruhen|portionen|portion|personen|ergibt|menge/g;
const VALUE_RE = /\d+(?:[.,]\d+)?\s*(?:[-–]\s*\d+\s*)?(?:std\.?|stunden?|h|min\.?|minuten?|portionen?|personen?|stk\.?|stuck|stück)(?![\p{L}])/giu;

function labelKeys(line: string): (keyof RecipeTimes | "servings")[] | null {
  const n = normalizeText(line);
  const found = n.match(LABEL_RE);
  if (!found || found.length < 2 || n.replace(LABEL_RE, "").trim() !== "") return null;
  const keys: (keyof RecipeTimes | "servings")[] = [];
  for (const f of found) {
    const k = LABEL_KEYS.find(([re]) => re.test(f))?.[1];
    if (!k) return null;
    keys.push(k);
  }
  return keys;
}

/** Zeile mit den Werten zu einer Kopfzeile: gleich viele Werte wie Angaben, sonst null. */
function pairValues(keys: (keyof RecipeTimes | "servings")[], valueLine: string): { servings: number | null; times: RecipeTimes } | null {
  const vals = valueLine.match(VALUE_RE);
  if (!vals || vals.length !== keys.length) return null;
  const out: { servings: number | null; times: RecipeTimes } = { servings: null, times: {} };
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i] as keyof RecipeTimes | "servings";
    const v = vals[i] as string;
    if (k === "servings") {
      if (/portion|person|stk|st[uü]ck/i.test(v)) out.servings = Number((/\d+/.exec(v) as RegExpExecArray)[0]);
      else return null;
    } else {
      const d = parseDurationText(v);
      if (d === null) return null;
      out.times[k] = d;
    }
  }
  return out;
}

interface Card {
  /** Zeilen der Rezeptkarte (ohne den Titelblock, falls er gefunden wurde) */
  lines: string[];
  title?: string;
}

/**
 * Webseiten (als PDF gedruckt oder kopiert) enthalten außer dem Rezept Navigation, Einleitung, Werbung und Kommentare.
 * Erkennt die Rezeptkarte: Sie beginnt bei der ersten Zutatenüberschrift, auf die wirklich Mengenzeilen folgen (Überschriften über
 * Fließtext, z. B. "Zutaten für Pesto Rosso" in der Einleitung, zählen nicht) und endet bei Nährwerten/Kommentaren/Fußzeile.
 * Bei einem schlichten Rezepttext ohne solchen Ballast wird null geliefert (dann gilt der normale Weg).
 */
function findRecipeCard(lines: string[]): Card | null {
  const heads: number[] = [];
  lines.forEach((l, i) => {
    if (l.trim() && headerKind(l) === "ingredients") heads.push(i);
  });
  const start = heads.find((i) => quantityScore(lines, i) >= 2);
  if (start === undefined) return null;
  const falseHeads = heads.filter((i) => i < start);
  const before = lines.slice(0, start).filter((l) => l.trim()).length;
  const webPage = falseHeads.length > 0 || before > 40;

  // Ende: erste Schlussmarke nach dem ersten Schrittkopf (sonst nach der Zutatenüberschrift)
  const stepAt = lines.findIndex((l, i) => i > start && l.trim() !== "" && headerKind(l) === "steps");
  const from = stepAt > start ? stepAt : start;
  let end = lines.findIndex((l, i) => i > from && l.trim() !== "" && headerKind(l) === "end");
  if (end < 0) end = lines.length;
  if (!webPage && end === lines.length) return null;

  // Titel und Beginn der Karte
  let first = webPage ? start : 0;
  let title: string | undefined;
  if (webPage) {
    const near = Math.max(0, start - 60);
    let crumb: string | undefined;
    for (let i = 0; i < start; i++) {
      const l = (lines[i] as string).trim();
      if (BREADCRUMB.test(l) && l.split(/\s+[\/›»>|]\s+/).length >= 3) crumb = (l.split(/\s+[\/›»>|]\s+/).pop() as string).trim();
    }
    const nonEmpty = (from: number, dir: -1 | 1): number => {
      for (let i = from; i >= 0 && i < lines.length; i += dir) if ((lines[i] as string).trim()) return i;
      return -1;
    };
    // Kopf der Karte: oberster Ankerpunkt (Bewertung, Druckknopf) vor den Zutaten
    let anchor = -1;
    for (let i = near; i < start; i++) if (CARD_ANCHOR.test(normalizeText(lines[i] as string))) { anchor = i; break; }
    // Titelblock: ein oder zwei Zeilen (zweite Zeile klein beginnend und kurz = Umbruch)
    const block = (t: number): { text: string; next: number } => {
      const a = (lines[t] as string).trim();
      const n = nonEmpty(t + 1, 1);
      const b = n >= 0 ? (lines[n] as string).trim() : "";
      if (b && /^\p{Ll}/u.test(b) && b.split(/\s+/).length <= 3 && !/[.!?:]$/.test(a)) return { text: `${a} ${b}`, next: n + 1 };
      return { text: a, next: t + 1 };
    };
    if (crumb) {
      // Titel der Karte: die Zeile (ggf. mit Umbruch) über den Zutaten, die den Anfang des Titels aus der Brotkrumenzeile trägt
      const nc = normalizeText(crumb);
      for (let i = start - 1; i >= near; i--) {
        const nl = normalizeText(lines[i] as string);
        if (nl.length >= 12 && nc.startsWith(nl)) {
          title = crumb;
          first = block(i).next;
          break;
        }
      }
      if (!title) {
        title = crumb;
        first = anchor >= 0 ? anchor : start;
      }
    } else if (anchor >= 0) {
      const up = nonEmpty(anchor - 1, -1);
      if (up >= 0) {
        const l1 = (lines[up] as string).trim();
        const up2 = nonEmpty(up - 1, -1);
        if (/^\p{Ll}/u.test(l1) && l1.split(/\s+/).length <= 3 && up2 >= 0) {
          title = `${(lines[up2] as string).trim()} ${l1}`;
        } else title = l1;
        if (title.length > 110 || /[.!?]$/.test(title)) title = undefined;
        else first = anchor;
      }
    }
  }
  const card: Card = { lines: lines.slice(first, end) };
  if (title) card.title = title;
  return card;
}

export function parseRecipeText(
  input: string,
  opts: { sourceKind?: RecipeSource["kind"]; sourceUrl?: string; language?: string } = {},
): RecipeDraft {
  const text = cleanOcrText(input);
  let lines = text.split("\n");
  const warnings: string[] = [];
  const card = findRecipeCard(lines);
  if (card) lines = card.lines;
  const extra: string[] = [];
  const nutriLines: string[] = [];
  let nutriTitle = "";

  let servings: number | null = null;
  const times: RecipeTimes = {};
  const pre: string[] = [];
  const ingLines: string[] = [];
  const stepLines: string[] = [];
  const noteLines: string[] = [];
  let section: "pre" | "ingredients" | "steps" | "notes" | "nutrition" | "end" = "pre";
  let sawHeaders = false;
  const hasIngHeader = lines.some((l) => headerKind(l) === "ingredients");
  const hasStepHeader = lines.some((l) => headerKind(l) === "steps");

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li] as string;
    // Kopfzeile mit Werten darunter ("ZUBEREITUNG  ZEIT GESAMT  PORTIONEN" / "15 Minuten  15 Minuten  6 Portionen")
    const keys = line.trim() ? labelKeys(line) : null;
    if (keys) {
      let vj = li + 1;
      while (vj < lines.length && !(lines[vj] as string).trim()) vj++;
      const paired = vj < lines.length ? pairValues(keys, lines[vj] as string) : null;
      if (paired) {
        if (paired.servings !== null && servings === null) servings = paired.servings;
        Object.assign(times, paired.times);
        li = vj;
        continue;
      }
    }
    const kind = headerKind(line);
    if (kind) {
      if (kind !== "end") sawHeaders = true;
      section = kind;
      if (kind === "nutrition") nutriTitle = sentenceCase(line.trim().replace(/[:：]\s*$/, ""));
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
    if (section === "end") continue;
    if (section === "pre") {
      if (!NOISE_LINE.test(normalizeText(line))) pre.push(line);
    } else if (section === "ingredients") ingLines.push(line);
    else if (section === "steps") stepLines.push(line);
    else if (section === "nutrition") nutriLines.push(line);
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
  let title = card?.title ?? preNonEmpty[0]?.trim() ?? "";
  title = title.replace(/^(rezept|recipe)\s*[:\-]\s*/i, "");
  title = titleCaseIfShouting(title);
  const descParts = card?.title ? preNonEmpty : preNonEmpty.slice(1);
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
    if (!startsQty && isShouting(l) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 8) {
      // "DU BENÖTIGST EINEN MULTI-ZERKLEINERER" ist ein Hinweis, "FÜR DEN TEIG" eine Gruppe
      if (/benotig|utensil|equipment|zubehor|you (will )?need/.test(normalizeText(l))) extra.push(sentenceCase(l));
      else group = titleCaseIfShouting(l.replace(/[:：]\s*$/, "").trim());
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
  const steps: DraftStep[] = [];
  for (const t of splitSteps(stepLines)) {
    // "1. HINWEIS: …" steht auf Webseiten zwischen den Schritten, ist aber kein Schritt
    if (/^(hinweis|tipp|anmerkung|note|tip)\s*\d*\s*:/i.test(t)) extra.push(t.replace(/^[\p{L}]+/u, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()));
    else steps.push({ text: t });
  }
  const addToDescription = (n: string): void => {
    if (n) description = description ? `${description}\n\n${n}` : n;
  };
  if (noteLines.length) addToDescription(joinLines(noteLines));
  for (const e of extra) addToDescription(e);
  if (nutriLines.some((l) => l.trim())) addToDescription(`${nutriTitle || "Nährwerte"}: ${joinLines(nutriLines)}`);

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
