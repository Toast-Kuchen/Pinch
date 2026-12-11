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
