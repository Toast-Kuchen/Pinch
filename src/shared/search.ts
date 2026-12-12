/**
 * Offline-Suche: läuft vollständig im Speicher auf der lokalen Rezeptkopie.
 */
import type { CategoryDoc, RecipeDoc, TranslationDoc } from "./model.js";
import { expandTags, recipeTags } from "./tags.js";
import { normalizeText, stem, tokenize } from "./text.js";

export interface IndexEntry {
  id: string;
  recipe: RecipeDoc;
  title: string; // normalisiert
  haystack: string; // Beschreibung, Notizen, Quelle (normalisiert)
  ingredientWords: string[][]; // je Zutat: Wörter (normalisiert)
  ingredientNames: string[]; // Originalnamen
  /** Schlagworte (alte Kategorien zuerst, dann berechnete), wie angezeigt */
  tags: string[];
  /** Schlagworte normalisiert, zum Suchen */
  tagText: string;
  /** Schlagworte mit Folgerung ("vegan" gilt auch als "vegetarisch"), normalisiert, zum Filtern */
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
    return {
      id: r._id,
      recipe: r,
      title: normalizeText(r.title),
      haystack: normalizeText([r.description, r.notes, r.source?.title, r.source?.author].filter(Boolean).join(" ")),
      ingredientWords: r.ingredients.map((i) => tokenize(i.name)),
      ingredientNames: r.ingredients.map((i) => i.name),
      tags,
      tagText: normalizeText(tags.join(" ")),
      tagKeys: new Set(expandTags(tags).map((t) => normalizeText(t))),
      translationTitle: normalizeText(trs.map((t) => t.title).join(" ")),
      translationText: normalizeText(trs.flatMap((t) => [t.description, ...t.ingredients.map((i) => i.name)]).join(" ")),
    };
  });
}

/** Passt der Suchbegriff auf ein Wort? Präfix, Wortstamm oder (bei Komposita) Teilstring ab 4 Zeichen. */
export function wordMatches(term: string, word: string): boolean {
  if (!term || !word) return false;
  if (word.startsWith(term)) return true;
  const ts = stem(term);
  const ws = stem(word);
  if (ts.length >= 3 && (ws.startsWith(ts) || ts.startsWith(ws) && ws.length >= 3)) return true;
  if (term.length >= 4 && word.includes(term)) return true;
  return false;
}

function matchIngredient(termTokens: string[], words: string[][]): boolean {
  if (termTokens.length === 0) return false;
  return words.some((ws) => termTokens.every((t) => ws.some((w) => wordMatches(t, w))));
}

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
    for (const tok of textTokens) {
      const inTitle = tok.length > 0 && e.title.split(" ").some((w) => wordMatches(tok, w));
      const inTrTitle = e.translationTitle.split(" ").some((w) => wordMatches(tok, w));
      const inIng = e.ingredientWords.some((ws) => ws.some((w) => wordMatches(tok, w)));
      const inTag = e.tagText.split(" ").some((w) => wordMatches(tok, w));
      const inText = e.haystack.includes(tok) || e.translationText.includes(tok);
      if (inTitle) score += 10;
      else if (inTrTitle) score += 8;
      else if (inIng) score += 5;
      else if (inTag) score += 4;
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
