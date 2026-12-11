import { tokenize } from "./text.js";

const STOP: Record<string, string[]> = {
  de: ["und", "der", "die", "das", "mit", "ein", "eine", "den", "dem", "in", "zu", "von", "bei", "für", "ist", "werden", "dann", "minuten", "zutaten", "zubereitung", "etwas", "nach", "auf", "oder", "bis", "ofen", "backen", "rühren", "geben", "mehl", "zucker", "salz", "eier", "butter"],
  en: ["and", "the", "with", "of", "to", "in", "for", "a", "add", "until", "minutes", "ingredients", "instructions", "directions", "mix", "bake", "stir", "oven", "cup", "cups", "flour", "sugar", "salt", "eggs", "butter", "then", "until"],
  fr: ["et", "le", "la", "les", "des", "de", "du", "avec", "pour", "dans", "une", "un", "minutes", "ingrédients", "ingredients", "préparation", "preparation", "ajouter", "mélanger", "four", "farine", "sucre", "sel", "oeufs", "beurre", "puis"],
  it: ["e", "il", "lo", "la", "gli", "le", "di", "con", "per", "in", "una", "un", "minuti", "ingredienti", "preparazione", "aggiungere", "mescolare", "forno", "farina", "zucchero", "sale", "uova", "burro", "poi"],
  es: ["y", "el", "la", "los", "las", "de", "con", "para", "en", "una", "un", "minutos", "ingredientes", "preparación", "preparacion", "añadir", "mezclar", "horno", "harina", "azúcar", "azucar", "sal", "huevos", "mantequilla", "luego"],
};

/**
 * Einfache Spracherkennung per Stoppwort-Zählung.
 * Gibt "und" zurück, wenn kein klarer Gewinner existiert.
 */
export function detectLanguage(text: string): string {
  const toks = tokenize(text);
  if (toks.length < 3) return "und";
  const scores: Record<string, number> = {};
  for (const [lang, words] of Object.entries(STOP)) {
    const set = new Set(words.map((w) => tokenize(w).join(" ")));
    scores[lang] = toks.reduce((n, t) => n + (set.has(t) ? 1 : 0), 0);
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (!best || best[1] < 2) return "und";
  if (second && best[1] - second[1] < 1) return "und";
  return best[0];
}
