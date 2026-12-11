import { describe, expect, it } from "vitest";
import { findDuplicates, normalizeUrl } from "./duplicates.js";
import { emptyRecipe, type RecipeDoc } from "./model.js";

function mk(title: string, ings: string[], url?: string): RecipeDoc {
  const r = emptyRecipe("d");
  r.title = title;
  r.ingredients = ings.map((n, i) => ({ id: String(i), amount: 1, unit: null, name: n }));
  if (url) r.source = { kind: "web", url };
  return r;
}
const existing = [
  mk("Omas Apfelkuchen", ["Mehl", "Zucker", "Eier", "Äpfel", "Butter"]),
  mk("Gulasch", ["Rindfleisch", "Zwiebeln", "Paprika"], "https://www.example.com/gulasch/?utm_source=x"),
  mk("Tiramisu", ["Mascarpone", "Löffelbiskuit", "Kaffee", "Eier"]),
];

describe("Duplikaterkennung", () => {
  it("erkennt gleichen Titel", () => {
    const m = findDuplicates({ title: "Omas Apfelkuchen", ingredients: [] }, existing);
    expect(m[0]?.title).toBe("Omas Apfelkuchen");
    expect(m[0]?.score).toBeGreaterThanOrEqual(0.85);
  });
  it("erkennt ähnlichen Titel mit gleichen Zutaten", () => {
    const m = findDuplicates({ title: "Apfelkuchen von Oma", ingredients: [{ name: "Mehl" }, { name: "Zucker" }, { name: "Ei" }, { name: "Apfel" }, { name: "Butter" }] }, existing);
    expect(m.length).toBeGreaterThan(0);
    expect(m[0]?.title).toBe("Omas Apfelkuchen");
  });
  it("erkennt gleiche Quelle trotz Tracking-Parametern", () => {
    expect(normalizeUrl("https://www.example.com/gulasch/?utm_source=x")).toBe(normalizeUrl("http://example.com/gulasch"));
    const m = findDuplicates({ title: "Ganz anderer Name", ingredients: [], source: { url: "https://example.com/gulasch" } }, existing);
    expect(m[0]).toMatchObject({ title: "Gulasch", score: 1, level: "sicher" });
  });
  it("meldet Unterschiedliches nicht", () => {
    expect(findDuplicates({ title: "Pizza Margherita", ingredients: [{ name: "Tomaten" }, { name: "Mozzarella" }] }, existing)).toEqual([]);
  });
  it("ignoriert das Rezept selbst", () => {
    expect(findDuplicates({ _id: existing[0]!._id, title: existing[0]!.title, ingredients: existing[0]!.ingredients }, [existing[0]!])).toEqual([]);
  });
});
