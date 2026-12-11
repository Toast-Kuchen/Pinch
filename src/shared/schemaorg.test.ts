import { describe, expect, it } from "vitest";
import { findRecipeNode, parseIsoDuration, recipeFromSchemaOrg } from "./schemaorg.js";

const ld = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", name: "x" },
    {
      "@type": ["Recipe"],
      name: "Linsensuppe &amp; Würstchen",
      description: "Deftig <b>und</b> gut",
      image: ["https://example.com/a.jpg", { "@type": "ImageObject", url: "https://example.com/b.jpg" }],
      author: { "@type": "Person", name: "Erika" },
      prepTime: "PT15M",
      cookTime: "PT1H",
      totalTime: "PT1H15M",
      recipeYield: ["4", "4 Portionen"],
      recipeCategory: "Suppe",
      recipeIngredient: ["250 g Linsen", "1 Zwiebel", "Salz"],
      recipeInstructions: [
        { "@type": "HowToSection", name: "Vorbereiten", itemListElement: [{ "@type": "HowToStep", text: "Linsen waschen." }] },
        { "@type": "HowToStep", text: "Alles <i>kochen</i>." },
      ],
    },
  ],
};

describe("schema.org Import", () => {
  it("findet Recipe im @graph", () => {
    expect(findRecipeNode(ld)).not.toBeNull();
    expect(findRecipeNode({ "@type": "Article" })).toBeNull();
  });
  it("übernimmt Felder", () => {
    const { draft, imageCandidates } = recipeFromSchemaOrg(findRecipeNode(ld)!, "https://example.com/r");
    expect(draft.title).toBe("Linsensuppe & Würstchen");
    expect(draft.description).toBe("Deftig und gut");
    expect(draft.servings).toBe(4);
    expect(draft.times).toMatchObject({ prepMinutes: 15, cookMinutes: 60, totalMinutes: 75 });
    expect(draft.ingredients).toHaveLength(3);
    expect(draft.ingredients[0]).toMatchObject({ amount: 250, unit: "g", name: "Linsen" });
    expect(draft.steps).toEqual([{ text: "Linsen waschen.", group: "Vorbereiten" }, { text: "Alles kochen." }]);
    expect(draft.source).toMatchObject({ kind: "web", url: "https://example.com/r", author: "Erika" });
    expect(draft.categories).toEqual(["Suppe"]);
    expect(imageCandidates).toEqual(["https://example.com/a.jpg", "https://example.com/b.jpg"]);
  });
  it("ISO-Dauer", () => {
    expect(parseIsoDuration("PT1H30M")).toBe(90);
    expect(parseIsoDuration("P0DT45M")).toBe(45);
    expect(parseIsoDuration("quatsch")).toBeNull();
  });
  it("Instruktionen als einzelner String mit Zeilenumbrüchen", () => {
    const { draft } = recipeFromSchemaOrg({ "@type": "Recipe", name: "X", recipeInstructions: "1. Eins\n2. Zwei" });
    expect(draft.steps.map((s) => s.text)).toEqual(["Eins", "Zwei"]);
  });
});
