import { describe, expect, it } from "vitest";
import { emptyRecipe, type CategoryDoc, type RecipeDoc, type TranslationDoc } from "./model.js";
import { buildIndex, searchRecipes, wordMatches } from "./search.js";

function mk(title: string, ings: string[], opts: Partial<RecipeDoc> = {}): RecipeDoc {
  const r = emptyRecipe("dev");
  r.title = title;
  r.ingredients = ings.map((n, i) => ({ id: `i${i}`, amount: 1, unit: null, name: n }));
  r.steps = [{ id: "s0", text: "Alles zubereiten." }]; // damit „Einfach“ vergeben werden kann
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
  it("Schlagwort-Filter: berechnete Schlagworte des festen Sets, alle müssen passen, alte Namen gelten weiter", () => {
    expect(titles({ tags: ["Eintopf & Suppe"] })).toEqual(["Tomatensuppe"]);
    expect(titles({ tags: ["eintopf & suppe", "Einfach"] })).toEqual(["Tomatensuppe"]);
    expect(titles({ tags: ["Eintopf & Suppe", "Pasta & Reis"] })).toEqual([]);
    expect(titles({ tags: ["Kuchen & Gebäck"] })).toEqual(["Apfelkuchen"]);
    expect(titles({ tags: ["Pasta & Reis"] }).sort()).toEqual(["Reispfanne", "Spaghetti Carbonara"]);
    expect(titles({ tags: ["Einfach"] })).toContain("Reispfanne");
  });
  it("eigene und entfernte Schlagworte wirken in Filter und Freitext; Wörter außerhalb des Sets nur in der Suche", () => {
    const edited = [
      mk("Tomatensuppe", ["Tomaten", "Zwiebeln", "Sahne"], { extraTags: ["Familienklassiker", "Hauptgericht"], hiddenTags: ["Suppe"] }),
      mk("Linsensuppe", ["Linsen", "Zwiebeln", "Möhren"]),
    ];
    const idx = buildIndex(edited, [], []);
    const t = (q: Parameters<typeof searchRecipes>[1]) => searchRecipes(idx, q).map((r) => r.recipe.title);
    expect(t({ tags: ["Hauptgericht"] })).toEqual(["Tomatensuppe"]);
    expect(t({ tags: ["Eintopf & Suppe"] })).toEqual(["Linsensuppe"]); // „Suppe“ entfernt = nicht mehr unter „Eintopf & Suppe“
    expect(t({ tags: ["Familienklassiker"] })).toEqual([]); // kein Schlagwort des Sets, kein Filter
    expect(t({ text: "familienklassiker" })).toEqual(["Tomatensuppe"]); // aber über die Suche zu finden
    expect(searchRecipes(idx, { text: "tomatensuppe" })[0]?.tags).toEqual(["Hauptgericht", "Einfach"]);
  });
  it("Schlagwörter stehen im Index und im Ergebnis, auch im Freitext auffindbar", () => {
    expect(searchRecipes(index, { text: "carbonara" })[0]?.tags).toContain("Pasta & Reis");
    expect(titles({ text: "suppe" })).toContain("Tomatensuppe");
    expect(titles({ text: "einfach" })).toHaveLength(4); // das Schlagwort wird auch im Freitext gefunden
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
  it("Komposita: kurzer Begriff am Wortende (Joghurteis für „eis“), aber Reis und Hinweis sind kein Eis", () => {
    expect(wordMatches("eis", "joghurteis")).toBe(true);
    expect(wordMatches("eis", "vanilleeis")).toBe(true);
    expect(wordMatches("eis", "speiseeis")).toBe(true);
    expect(wordMatches("eis", "eiscreme")).toBe(true);
    expect(wordMatches("eis", "reis")).toBe(false);
    expect(wordMatches("eis", "milchreis")).toBe(false);
    expect(wordMatches("eis", "basmatireis")).toBe(false);
    expect(wordMatches("eis", "hinweis")).toBe(false);
    expect(wordMatches("eis", "preis")).toBe(false);
    expect(wordMatches("eis", "fleisch")).toBe(false);
    expect(wordMatches("mus", "apfelmus")).toBe(true);
    expect(wordMatches("tee", "eistee")).toBe(true);
    expect(wordMatches("eis", "ei")).toBe(false);
  });
  it("Suche nach „eis“ findet das Joghurteis (Titel) vor Rezepten mit Eis als Zutat und nicht Reis oder „Hinweis“", () => {
    const eisRecipes = [
      mk("Cremiges Joghurteis", ["Joghurt", "Sahne", "Zucker"]),
      mk("Hefeklöße mit Kirschsoße", ["Mehl", "Hefe", "Vanilleeis"], { description: "Dazu passt Vanilleeis." }),
      mk("Pesto Rosso", ["Tomaten", "Öl"], { description: "Hinweis: Passt zu Reis und Speisen aller Art. Preis nicht gerechnet." }),
      mk("Gebratener Reis", ["Reis", "Ei", "Möhren"], { description: "Ein Hinweis zum Reis." }),
      mk("Eisbergsalat", ["Eisbergsalat", "Gurke"]),
    ];
    const idx = buildIndex(eisRecipes);
    const found = searchRecipes(idx, { text: "eis" }).map((r) => r.recipe.title);
    expect(found[0]).toBe("Cremiges Joghurteis"); // das letzte Glied bestimmt das Gericht: Joghurteis ist Eis
    expect(found.indexOf("Eisbergsalat")).toBeLessThan(found.indexOf("Hefeklöße mit Kirschsoße")); // Titel vor Zutat
    expect(found).toContain("Hefeklöße mit Kirschsoße");
    expect(found).not.toContain("Pesto Rosso");
    expect(found).not.toContain("Gebratener Reis");
  });
  it("Beschreibung: nur ganze Wörter und Wortanfänge, keine Zufallstreffer in Buchstabenfolgen", () => {
    const idx = buildIndex([mk("Brot", ["Mehl"], { description: "Das Zeitlimit beträgt zwei Stunden. Einweichen nicht nötig." })]);
    expect(searchRecipes(idx, { text: "eit" }).length).toBe(0);
    expect(searchRecipes(idx, { text: "ein" }).length).toBe(1); // Wortanfang "einweichen"
    expect(searchRecipes(idx, { text: "zeitlimit" }).length).toBe(1);
  });
  it("leere Suche liefert alle Rezepte", () => {
    expect(titles({}).length).toBe(4);
  });
});
