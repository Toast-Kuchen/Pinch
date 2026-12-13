/**
 * Hilfen für Übersetzungen: Texte sammeln, Ergebnis zurückschreiben, Änderungen am Original erkennen.
 * Das Original wird dabei nie verändert.
 */
import type { RecipeDoc, TranslationDoc } from "./model.js";

/** Alle übersetzbaren Texte eines Rezepts in fester Reihenfolge (leere Texte bleiben leer). */
export function translatableTexts(r: Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps">): string[] {
  return [
    r.title,
    r.description,
    r.notes,
    ...r.ingredients.map((i) => i.name),
    ...r.ingredients.map((i) => i.note ?? ""),
    ...r.steps.map((s) => s.text),
  ];
}

/** Fügt übersetzte Texte (gleiche Reihenfolge wie translatableTexts) zu den Teilen einer Übersetzung zusammen. */
export function translationParts(
  r: Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps">,
  out: readonly string[],
): Pick<TranslationDoc, "title" | "description" | "notes" | "ingredients" | "steps"> {
  const n = r.ingredients.length;
  const m = r.steps.length;
  if (out.length !== 3 + 2 * n + m) throw new Error("Die Übersetzung hat eine unerwartete Länge.");
  const at = (i: number) => out[i] ?? "";
  return {
    title: at(0) || r.title,
    description: at(1),
    notes: at(2),
    ingredients: r.ingredients.map((ing, i) => {
      const note = at(3 + n + i);
      return { id: ing.id, name: at(3 + i) || ing.name, ...(note ? { note } : {}) };
    }),
    steps: r.steps.map((s, i) => ({ id: s.id, text: at(3 + 2 * n + i) || s.text })),
  };
}

/** Kurzer, stabiler Fingerabdruck (djb2) des übersetzbaren Originaltexts. */
export function textFingerprint(r: Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps">): string {
  const s = translatableTexts(r).join("\u0001");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** true, wenn das Original seit der Übersetzung inhaltlich geändert wurde. */
export function translationOutdated(r: RecipeDoc, t: Pick<TranslationDoc, "basedOnRev">): boolean {
  return !!t.basedOnRev && t.basedOnRev !== textFingerprint(r);
}

// ---------------- Automatische Übersetzung (reine Teile) ----------------
// Der Abruf selbst liegt in src/lib/translate.ts; hier steht nur, was sich ohne Netz testen lässt:
// Texte in kleine Häppchen teilen, Ergebnisse säubern und wieder zusammensetzen.

/** Länge in UTF-8-Bytes (der Dienst begrenzt eine Anfrage in Bytes, nicht in Zeichen). */
export function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** Ein Häppchen Text mit dem Leerraum, der im Original danach stand (Leerzeichen, Zeilenumbrüche). */
export interface TextChunk {
  text: string;
  tail: string;
}

const STOPS = ".!?…";
const isStop = (c: string | undefined) => c !== undefined && STOPS.includes(c);

/** Zerlegt einen zu langen Satz an Leerzeichen in Stücke von höchstens maxBytes. */
function hardSplit(s: string, maxBytes: number): string[] {
  const out: string[] = [];
  let rest = s.trim();
  while (utf8Length(rest) > maxBytes) {
    let cut = 0;
    let bytes = 0;
    for (const ch of rest) {
      const b = utf8Length(ch);
      if (bytes + b > maxBytes) break;
      bytes += b;
      cut += ch.length;
    }
    if (cut === 0) break;
    let at = rest.lastIndexOf(" ", cut);
    if (at <= 0) at = cut;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Teilt einen Text in Häppchen von höchstens maxBytes (Satzgrenzen, sonst Leerzeichen).
 * Absätze bleiben getrennt; der Leerraum zwischen den Häppchen wird mitgeführt, damit das Ergebnis wieder dieselbe Form hat.
 */
export function splitForTranslation(text: string, maxBytes = 450): TextChunk[] {
  const t = text.trim();
  const n = t.length;
  const units: TextChunk[] = [];
  let i = 0;
  while (i < n) {
    let j = i;
    while (j < n) {
      const c = t[j]!;
      if (c === "\n") break;
      if (isStop(c)) {
        j++;
        while (j < n && isStop(t[j])) j++;
        if (j >= n || /\s/.test(t[j]!)) break;
        continue;
      }
      j++;
    }
    let k = j;
    while (k < n && /\s/.test(t[k]!)) k++;
    const body = t.slice(i, j);
    const tail = t.slice(j, k);
    const pieces = hardSplit(body, maxBytes);
    pieces.forEach((p, idx) => units.push({ text: p, tail: idx === pieces.length - 1 ? tail : " " }));
    i = k > i ? k : i + 1;
  }
  const chunks: TextChunk[] = [];
  for (const u of units) {
    const last = chunks[chunks.length - 1];
    if (last && !last.tail.includes("\n") && utf8Length(last.text + last.tail + u.text) <= maxBytes) {
      last.text = last.text + last.tail + u.text;
      last.tail = u.tail;
    } else {
      chunks.push({ ...u });
    }
  }
  return chunks;
}

/** Hat der Text überhaupt Buchstaben? Reine Zahlen und Striche werden nicht an den Dienst geschickt. */
export function hasLetters(text: string): boolean {
  return /\p{L}/u.test(text);
}

function entity(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

/** Säubert eine Antwort des Dienstes: HTML-Zeichen auflösen, geschützte Leerzeichen durch normale ersetzen. */
export function cleanTranslated(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => entity(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => entity(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[   ]/g, " ")
    .trim();
}

export interface TranslationPlan {
  /** je Text: seine Häppchen, oder null, wenn er nicht übersetzt wird (leer, nur Zahlen) */
  chunks: (TextChunk[] | null)[];
  /** die verschiedenen Häppchen-Texte, die an den Dienst gehen (gleiche Texte nur einmal) */
  jobs: string[];
  /** Anzahl Zeichen aller Aufträge (für den Hinweis auf das Tageslimit) */
  characters: number;
}

/** Plant die Übersetzung: welche Häppchen gehen an den Dienst. */
export function planTranslation(texts: readonly string[], maxBytes = 450): TranslationPlan {
  const chunks = texts.map((t) => (hasLetters(t) ? splitForTranslation(t, maxBytes) : null));
  const jobs: string[] = [];
  const seen = new Set<string>();
  for (const list of chunks) {
    for (const c of list ?? []) {
      if (!seen.has(c.text)) {
        seen.add(c.text);
        jobs.push(c.text);
      }
    }
  }
  return { chunks, jobs, characters: jobs.reduce((n, j) => n + j.length, 0) };
}

/** Setzt die Antworten (gleiche Reihenfolge wie plan.jobs) zu Texten in der Reihenfolge der Originale zusammen. */
export function assembleTranslation(texts: readonly string[], plan: TranslationPlan, results: readonly string[]): string[] {
  if (results.length !== plan.jobs.length) throw new Error("Die Übersetzung hat eine unerwartete Länge.");
  const byJob = new Map<string, string>(plan.jobs.map((j, k) => [j, cleanTranslated(results[k] ?? "")]));
  return texts.map((orig, i) => {
    const list = plan.chunks[i];
    if (!list) return orig;
    return list.map((c) => (byJob.get(c.text) || c.text) + c.tail).join("");
  });
}

type Translatable = Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps">;

/** Abschnittsnamen („Für den Teig“) der Zutaten und Schritte, jeder nur einmal, in Reihenfolge des Auftretens. */
export function translatableGroups(r: Translatable): string[] {
  const out: string[] = [];
  for (const g of [...r.ingredients.map((i) => i.group), ...r.steps.map((s) => s.group)]) {
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

/** Alle Texte, die bei der automatischen Übersetzung an den Dienst gehen: translatableTexts, danach die Abschnittsnamen. */
export function autoTranslationTexts(r: Translatable): string[] {
  return [...translatableTexts(r), ...translatableGroups(r)];
}

/** Baut aus den übersetzten Texten (Reihenfolge von autoTranslationTexts) die Teile einer Übersetzung. */
export function autoTranslationParts(
  r: Translatable,
  out: readonly string[],
): Pick<TranslationDoc, "title" | "description" | "notes" | "ingredients" | "steps"> & { groups?: Record<string, string> } {
  const base = 3 + 2 * r.ingredients.length + r.steps.length;
  const groupNames = translatableGroups(r);
  if (out.length !== base + groupNames.length) throw new Error("Die Übersetzung hat eine unerwartete Länge.");
  const parts = translationParts(r, out.slice(0, base));
  const groups: Record<string, string> = {};
  groupNames.forEach((g, k) => {
    const t = (out[base + k] ?? "").trim();
    if (t && t !== g) groups[g] = t;
  });
  return Object.keys(groups).length ? { ...parts, groups } : parts;
}
