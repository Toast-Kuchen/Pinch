import { describe, expect, it } from "vitest";
import type { RecipeDoc } from "@rezept/shared";
import { recipeAsText } from "../src/lib/recipeText.js";

// erfundenes Rezept: Zutaten und Schritte mit Abschnitten, das Ende ohne Abschnitt
const recipe = {
  _id: "recipe:t1",
  type: "recipe",
  title: "Beerenkuchen",
  description: "",
  language: "de",
  categoryIds: [],
  favorite: false,
  servings: 4,
  times: {},
  ingredients: [
    { id: "a", name: "Mehl", amount: 200, unit: "g", group: "Teig" },
    { id: "b", name: "Beeren", amount: 300, unit: "g", group: "Belag" },
    { id: "c", name: "Puderzucker", amount: null, unit: null },
  ],
  steps: [
    { id: "s1", text: "Teig kneten.", group: "Teig" },
    { id: "s2", text: "Beeren verteilen.", group: "Belag" },
    { id: "s3", text: "Backen." },
  ],
  source: { kind: "manual" },
  coverImageId: null,
  imageIds: [],
  notes: "",
} as unknown as RecipeDoc;

describe("recipeAsText", () => {
  it("Abschnitte der Zutaten und Schritte stehen im Text, ein Eintrag ohne Abschnitt wird mit Leerzeile abgesetzt", () => {
    const lines = recipeAsText(recipe, 4, null).split("\n");
    const z = lines.indexOf("Zutaten:");
    expect(lines.slice(z, z + 9)).toEqual(["Zutaten:", "Teig:", "- 200 g Mehl", "Belag:", "- 300 g Beeren", "", "- Puderzucker", "", "Zubereitung:"]);
    const s = lines.indexOf("Zubereitung:");
    expect(lines.slice(s)).toEqual(["Zubereitung:", "Teig:", "1. Teig kneten.", "Belag:", "2. Beeren verteilen.", "", "3. Backen."]);
  });

  it("ohne Abschnitte bleibt der Text wie bisher", () => {
    const r = { ...recipe, ingredients: [{ id: "a", name: "Mehl", amount: 200, unit: "g" }], steps: [{ id: "s1", text: "Backen." }] } as unknown as RecipeDoc;
    const lines = recipeAsText(r, 4, null).split("\n");
    expect(lines).toContain("- 200 g Mehl");
    expect(lines.slice(lines.indexOf("Zubereitung:"))).toEqual(["Zubereitung:", "1. Backen."]);
  });
});
