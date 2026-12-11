import { emptyRecipe, newItemId, normalizeText, type CategoryDoc, type RecipeDoc, type RecipeDraft } from "@rezept/shared";
import { getDeviceInfo } from "../db/store.js";

/** Wandelt einen automatisch erkannten Entwurf in ein (noch ungespeichertes) Rezept zur Kontrolle um. */
export function draftToRecipe(d: RecipeDraft, categories: readonly CategoryDoc[]): RecipeDoc {
  const r = emptyRecipe(getDeviceInfo().id);
  r.title = d.title;
  r.description = d.description;
  r.language = d.language || "und";
  r.servings = d.servings;
  r.times = { ...d.times };
  r.ingredients = d.ingredients.map((i) => ({
    id: newItemId(),
    amount: i.amount,
    ...(i.amountMax != null ? { amountMax: i.amountMax } : {}),
    unit: i.unit,
    name: i.name,
    ...(i.note ? { note: i.note } : {}),
    ...(i.group ? { group: i.group } : {}),
  }));
  r.steps = d.steps.map((s) => ({ id: newItemId(), text: s.text, ...(s.group ? { group: s.group } : {}) }));
  r.source = { ...d.source, importedAt: new Date().toISOString() };
  const byName = new Map(categories.map((c) => [normalizeText(c.name), c._id]));
  r.categoryIds = d.categories.map((n) => byName.get(normalizeText(n))).filter((x): x is string => !!x);
  return r;
}
