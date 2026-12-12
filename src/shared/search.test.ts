import { describe, expect, it } from "vitest";
import { emptyRecipe, type CategoryDoc, type RecipeDoc, type TranslationDoc } from "./model.js";
import { buildIndex, searchRecipes, wordMatches } from "./search.js";

function mk(title: string, ings: string[], opts: Partial<RecipeDoc> = {}): RecipeDoc {
  const r = emptyRecipe("dev");
  r.title = title;
  r.ingredients = ings.map((n, i) => ({ id: `i${i}`, amount: 1, unit: null, name: n }));
  return Object.assign(r, opts);
}
const cat: CategoryDoc = { _id: "category:1", type: "category", name: "Kuchen", sortOrder: 1, schemaVersion: 1, createdAt: "", updatedAt: "", updatedBy: "d" };
const recipes = [
  mk("Apfelkuchen", ["Mehl", "Äpfel", "Zucker", "Eier", "Butter"], { categoryIds: ["category:1"] }),
  mk("Spaghetti Carbonara", ["Spaghetti", "Eier", "Speck", "Parmesan"], { favorite: true }),
  mk("Tomatensuppe", ["Tomaten", "Zwiebeln", "Sahne"]),
  mk("Reispfanne", ["Reis", "Zwiebel", "Paprika"]),
];
const tr: TranslationDoc = { _id: "translation:x:de", type: "translation", recipeId: recipes[1]!._id, lang: "de", title: "Nudeln Carbonara", description: "", ingredients: [], steps: [], notes: "", auto: true, schemaVersion: 1, createdAt: "", updatedAt: "", updatedBy: "d" };
const index = buildIndex(recipes, [cat], [tr]);
const titles = (q: Parameters<typeof searchRecipes>[1]) => searchRecipes(index, q).map((r) => r.recipe.title);

describe("Suche", () => {
  it("nach Rezeptname", () => {
    expect(titles({ text: "apfel" })).toContain("Apfelkuchen");
    expect(titles({ text: "carbonara" })).toEqual(["Spaghetti Carbonara"]);
  });
  it("ignoriert Groß-/Kleinschreibung und Umlaute", () => {
    expect(titles({ text: "AEPFEL" }).length).toBe(0); // ae != ä: bewusst nicht gleichgesetzt
    expect(titles({ text: "Äpfel" })).toContain("Apfelkuchen");
    expect(titles({ text: "apfel" })).toContain("Apfelkuchen");
  });
  it("nach einer Zutat (Plural/Singular)", () => {
    expect(titles({ ingredients: ["Zwiebel"] }).sort()).toEqual(["Reispfanne", "Tomatensuppe"]);
    expect(titles({ ingredients: ["Tomate"] })).toEqual(["Tomatensuppe"]);
  });
  it("kein falscher Treffer: 'ei' passt nicht auf 'Reis'", () => {
    expect(titles({ ingredients: ["ei"] }).sort()).toEqual(["Apfelkuchen", "Spaghetti Carbonara"]);
  });
  it("mehrere Zutaten: alle (UND)", () => {
    expect(titles({ ingredients: ["Eier", "Speck"] })).toEqual(["Spaghetti Carbonara"]);
    expect(titles({ ingredients: ["Eier", "Reis"] })).toEqual([]);
  });
  it("mehrere Zutaten: mindestens eine (ODER) mit Rangfolge", () => {
    const r = searchRecipes(index, { ingredients: ["Eier", "Mehl"], ingredientMode: "any" });
    expect(r[0]?.recipe.title).toBe("Apfelkuchen");
    expect(r[0]?.matchedIngredients).toEqual(["Eier", "Mehl"]);
    expect(r[1]?.missingIngredients).toEqual(["Mehl"]);
  });
  it("Kategorie und Favoriten", () => {
    expect(titles({ categoryIds: ["category:1"] })).toEqual(["Apfelkuchen"]);
    expect(titles({ favoritesOnly: true })).toEqual(["Spaghetti Carbonara"]);
    expect(titles({ favoritesOnly: true, text: "kuchen" })).toEqual([]);
  });
  it("Schlagwort-Filter: berechnete und alte Kategorien, alle müssen passen, vegan gilt auch als vegetarisch", () => {
    expect(titles({ tags: ["Suppe"] })).toEqual(["Tomatensuppe"]);
    expect(titles({ tags: ["suppe", "vegetarisch"] })).toEqual(["Tomatensuppe"]);
    expect(titles({ tags: ["Suppe", "Pasta"] })).toEqual([]);
    expect(titles({ tags: ["Kuchen"] })).toEqual(["Apfelkuchen"]);
    expect(titles({ tags: ["vegetarisch"] })).toContain("Reispfanne");
    expect(titles({ tags: ["vegan"] })).toEqual(["Reispfanne"]);
  });
  it("Schlagwörter stehen im Index und im Ergebnis, auch im Freitext auffindbar", () => {
    expect(searchRecipes(index, { text: "carbonara" })[0]?.tags).toContain("Pasta");
    expect(titles({ text: "suppe" })).toContain("Tomatensuppe");
    expect(titles({ text: "vegan" })).toEqual(["Reispfanne"]);
  });
  it("Kategoriename im Freitext", () => {
    expect(titles({ text: "kuchen" })).toEqual(["Apfelkuchen"]);
  });
  it("findet über Übersetzungstitel", () => {
    expect(titles({ text: "nudeln" })).toEqual(["Spaghetti Carbonara"]);
  });
  it("Komposita: Teilstring erst ab 4 Zeichen", () => {
    expect(wordMatches("butter", "erdnussbutter")).toBe(true);
    expect(wordMatches("ei", "reis")).toBe(false);
    expect(wordMatches("ol", "schokolade")).toBe(false);
  });
  it("leere Suche liefert alle Rezepte", () => {
    expect(titles({}).length).toBe(4);
  });
});
