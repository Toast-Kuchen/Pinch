/**
 * Offline-Suche: läuft vollständig im Speicher auf der lokalen Rezeptkopie.
 */
import type { CategoryDoc, RecipeDoc, TranslationDoc } from "./model.js";
import { expandTags, freeTags, recipeTags } from "./tags.js";
import { normalizeText, stem, tokenize } from "./text.js";

export interface IndexEntry {
  id: string;
  recipe: RecipeDoc;
  title: string; // normalisiert
  haystack: string; // Beschreibung, Notizen, Quelle (normalisiert)
  ingredientWords: string[][]; // je Zutat: Wörter (normalisiert)
  ingredientNames: string[]; // Originalnamen
  /** Schlagworte des festen Sets (Gerichtsart, Eigenschaften), wie angezeigt */
  tags: string[];
  /** Schlagworte plus Wörter außerhalb des Sets (alte Kategorien, frühere eigene Schlagworte), normalisiert, zum Suchen */
  tagText: string;
  /** Schlagworte mit Folgerung ("Eis" gilt auch als "Dessert & Creme"), normalisiert, zum Filtern */
  tagKeys: Set<string>;
  translationTitle: string; // normalisiert
  translationText: string; // normalisiert
}

export interface SearchQuery {
  /** Freitext (Name, Zutat, Schlagwort …); alle Wörter müssen vorkommen */
  text?: string;
  /** Zutaten-Filter */
  ingredients?: string[];
  /** "all": alle Zutaten müssen vorkommen; "any": mindestens eine */
  ingredientMode?: "all" | "any";
  categoryIds?: string[];
  /** Schlagwort-Filter (Anzeigenamen): das Rezept muss alle haben */
  tags?: string[];
  favoritesOnly?: boolean;
}

export interface SearchResult {
  id: string;
  recipe: RecipeDoc;
  score: number;
  tags: string[];
  matchedIngredients: string[];
  missingIngredients: string[];
}

export function buildIndex(
  recipes: readonly RecipeDoc[],
  categories: readonly CategoryDoc[] = [],
  translations: readonly TranslationDoc[] = [],
): IndexEntry[] {
  const trByRecipe = new Map<string, TranslationDoc[]>();
  for (const t of translations) {
    const arr = trByRecipe.get(t.recipeId) ?? [];
    arr.push(t);
    trByRecipe.set(t.recipeId, arr);
  }
  return recipes.map((r) => {
    const trs = trByRecipe.get(r._id) ?? [];
    const tags = recipeTags(r, categories);
    const free = freeTags(r, categories);
    return {
      id: r._id,
      recipe: r,
      title: normalizeText(r.title),
      haystack: normalizeText([r.description, r.notes, r.source?.title, r.source?.author].filter(Boolean).join(" ")),
      ingredientWords: r.ingredients.map((i) => tokenize(i.name)),
      ingredientNames: r.ingredients.map((i) => i.name),
      tags,
      tagText: normalizeText([...tags, ...free].join(" ")),
      tagKeys: new Set(expandTags(tags).map((t) => normalizeText(t))),
      translationTitle: normalizeText(trs.map((t) => t.title).join(" ")),
      translationText: normalizeText(trs.flatMap((t) => [t.description, ...t.ingredients.map((i) => i.name)]).join(" ")),
    };
  });
}

/**
 * Wörter, die auf den Begriff enden, aber ein anderes Wort sind: "Reis" und "Hinweis" sind kein "Eis".
 * Nur für kurze Begriffe nötig (Begriffe ab 4 Zeichen werden ohnehin überall im Wort gefunden).
 */
const NOT_COMPOUND_TAIL: Record<string, readonly string[]> = { eis: ["reis", "weis"] };

/**
 * Wie gut passt der Suchbegriff auf ein Wort?
 * 4 = ganzes Wort (oder gleicher Wortstamm), 3 = Ende eines Kompositums ("eis" in "Joghurteis": das letzte Glied
 * bestimmt im Deutschen, was etwas ist), 2 = Wortanfang oder Wortstamm-Anfang, 1 = mitten im Kompositum
 * ("apfel" in "Bratapfel", ab 4 Zeichen), 0 = kein Treffer.
 * Ein Wortende zählt ab 3 Zeichen, wenn davor mindestens 3 Zeichen stehen und das Wort nicht auf der Sperrliste steht.
 */
export function wordMatchLevel(term: string, word: string): 0 | 1 | 2 | 3 | 4 {
  if (!term || !word) return 0;
  if (word === term) return 4;
  if (word.startsWith(term)) return 2;
  const ts = stem(term);
  const ws = stem(word);
  if (ts.length >= 3 && (ws.startsWith(ts) || (ts.startsWith(ws) && ws.length >= 3))) return ts === ws ? 4 : 2;
  if (term.length >= 3 && word.length - term.length >= 3 && word.endsWith(term) && !(NOT_COMPOUND_TAIL[term] ?? []).some((b) => word.endsWith(b))) return 3;
  if (term.length >= 4 && word.includes(term)) return 1;
  return 0;
}

/** Passt der Suchbegriff auf ein Wort? Anfang, Wortstamm oder Teil eines Kompositums (siehe {@link wordMatchLevel}). */
export function wordMatches(term: string, word: string): boolean {
  return wordMatchLevel(term, word) > 0;
}

/** Bester Treffer des Begriffs in einer Wortliste (0 = keiner). */
function bestLevel(term: string, words: readonly string[]): number {
  let best = 0;
  for (const w of words) {
    const l = wordMatchLevel(term, w);
    if (l > best) best = l;
    if (best === 4) break;
  }
  return best;
}

function matchIngredient(termTokens: string[], words: string[][]): boolean {
  if (termTokens.length === 0) return false;
  return words.some((ws) => termTokens.every((t) => ws.some((w) => wordMatches(t, w))));
}

/** Punkte je Feld und Trefferstärke (siehe {@link wordMatchLevel}); der Titel zählt vor Zutaten, Schlagworten und Text. */
const TITLE_POINTS = [0, 7, 10, 11, 12];
const TR_TITLE_POINTS = [0, 6, 8, 9, 9];
const ING_POINTS = [0, 4, 5, 5, 5];
const TAG_POINTS = [0, 3, 4, 4, 4];

export function searchRecipes(index: readonly IndexEntry[], query: SearchQuery): SearchResult[] {
  const textTokens = tokenize(query.text ?? "");
  const ingTerms = (query.ingredients ?? []).map((i) => tokenize(i)).filter((t) => t.length > 0);
  const mode = query.ingredientMode ?? "all";
  const cats = query.categoryIds ?? [];
  const wantTags = (query.tags ?? []).map((t) => normalizeText(t)).filter(Boolean);
  const results: SearchResult[] = [];

  for (const e of index) {
    const r = e.recipe;
    if (query.favoritesOnly && !r.favorite) continue;
    if (cats.length > 0 && !cats.some((c) => r.categoryIds.includes(c))) continue;
    if (wantTags.length > 0 && !wantTags.every((t) => e.tagKeys.has(t))) continue;

    let score = 0;
    let ok = true;
    const titleWords = e.title.split(" ");
    const trTitleWords = e.translationTitle.split(" ");
    const tagWords = e.tagText.split(" ");
    const textWords = `${e.haystack} ${e.translationText}`.split(" ");
    for (const tok of textTokens) {
      // Je Feld zählt der beste Treffer; ein ganzes Wort oder Wortanfang zählt mehr als ein Teil eines Kompositums.
      const inTitle = bestLevel(tok, titleWords);
      const inTrTitle = bestLevel(tok, trTitleWords);
      const inIng = e.ingredientWords.reduce((m, ws) => Math.max(m, bestLevel(tok, ws)), 0);
      const inTag = bestLevel(tok, tagWords);
      const inText = bestLevel(tok, textWords);
      if (inTitle) score += TITLE_POINTS[inTitle]!;
      else if (inTrTitle) score += TR_TITLE_POINTS[inTrTitle]!;
      else if (inIng) score += ING_POINTS[inIng]!;
      else if (inTag) score += TAG_POINTS[inTag]!;
      else if (inText) score += 2;
      else {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    const matched: string[] = [];
    const missing: string[] = [];
    if (ingTerms.length > 0) {
      const originals = query.ingredients!.filter((i) => tokenize(i).length > 0);
      ingTerms.forEach((t, i) => {
        if (matchIngredient(t, e.ingredientWords)) matched.push(originals[i]!);
        else missing.push(originals[i]!);
      });
      if (mode === "all" && missing.length > 0) continue;
      if (mode === "any" && matched.length === 0) continue;
      score += matched.length * 6;
    }
    if (r.favorite) score += 1;
    results.push({ id: r._id, recipe: r, score, tags: e.tags, matchedIngredients: matched, missingIngredients: missing });
  }

  results.sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title, "de"));
  return results;
}
