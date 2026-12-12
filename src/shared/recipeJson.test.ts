import { describe, expect, it } from "vitest";
import { AI_IMPORT_PROMPT } from "./aiPrompt.js";
import { AI_JSON_WARNING, extractJsonText, findRecipeNodes, parseRecipeJson } from "./recipeJson.js";

const suppe = {
  "@context": "https://schema.org",
  "@type": "Recipe",
  name: "Testsuppe",
  recipeYield: "4 Portionen",
  prepTime: "PT10M",
  cookTime: "PT30M",
  recipeIngredient: ["500 g Kartoffeln", "1 l Brühe", "Salz"],
  recipeInstructions: [
    { "@type": "HowToStep", text: "Kartoffeln schälen." },
    { "@type": "HowToStep", text: "Alles kochen." },
  ],
};
const brot = { "@type": "Recipe", name: "Testbrot", recipeIngredient: ["500 g Mehl"], recipeInstructions: ["Kneten.", "Backen."] };

const ok = (input: string) => {
  const r = parseRecipeJson(input);
  if (!r || !r.ok) throw new Error(`kein Erfolg: ${JSON.stringify(r)}`);
  return r.drafts;
};

describe("parseRecipeJson: Erkennung", () => {
  it("gewöhnlicher Rezepttext ist kein JSON (null)", () => {
    expect(parseRecipeJson("Käsekuchen\n\nZutaten:\n500 g Quark\n\nZubereitung:\n1. Rühren.")).toBeNull();
    expect(parseRecipeJson("[Rezept] Kuchen\n500 g Mehl")).toBeNull();
    expect(parseRecipeJson("Backe bei {180 °C} Umluft")).toBeNull();
  });
  it("ein Objekt", () => {
    const [d] = ok(JSON.stringify(suppe));
    expect(d).toMatchObject({ title: "Testsuppe", servings: 4 });
    expect(d?.times).toMatchObject({ prepMinutes: 10, cookMinutes: 30 });
    expect(d?.ingredients.map((i) => i.name)).toEqual(["Kartoffeln", "Brühe", "Salz"]);
    expect(d?.steps.map((s) => s.text)).toEqual(["Kartoffeln schälen.", "Alles kochen."]);
  });
  it("Codeblock mit Text davor und danach", () => {
    const text = `Hier ist das Rezept:\n\n\`\`\`json\n${JSON.stringify(suppe, null, 2)}\n\`\`\`\n\nGuten Appetit!`;
    expect(ok(text)[0]?.title).toBe("Testsuppe");
  });
  it("JSON mit Text davor, aber ohne Codeblock", () => {
    expect(ok(`Gerne!\n${JSON.stringify(suppe)}\nViel Erfolg.`)[0]?.title).toBe("Testsuppe");
  });
  it("Liste mit mehreren Rezepten, Reihenfolge bleibt", () => {
    expect(ok(JSON.stringify([suppe, brot])).map((d) => d.title)).toEqual(["Testsuppe", "Testbrot"]);
  });
  it("@graph, ItemList und Umschlag-Objekt", () => {
    expect(ok(JSON.stringify({ "@graph": [{ "@type": "WebSite", name: "x" }, suppe] }))).toHaveLength(1);
    expect(ok(JSON.stringify({ "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: suppe }, { "@type": "ListItem", item: brot }] }))).toHaveLength(2);
    expect(ok(JSON.stringify({ rezepte: [suppe, brot] }))).toHaveLength(2);
  });
  it("ohne @type, aber mit Zutaten und Schritten", () => {
    expect(ok(JSON.stringify({ name: "Ohne Typ", recipeIngredient: ["1 Ei"], recipeInstructions: ["Braten."] }))[0]?.title).toBe("Ohne Typ");
  });
  it("kaputtes JSON: verständliche Meldung statt Absturz", () => {
    const r = parseRecipeJson('{"@type": "Recipe", "name": "Abgeschnitten", "recipeIngredient": ["1 Ei"');
    expect(r).toMatchObject({ ok: false });
    expect(r && !r.ok && r.message).toMatch(/nicht lesbar/);
  });
  it("gültiges JSON ohne Rezept", () => {
    const r = parseRecipeJson('{"foo": [1, 2, {"bar": "baz"}]}');
    expect(r).toMatchObject({ ok: false });
    expect(r && !r.ok && r.message).toMatch(/kein Rezept/);
  });
  it("Sprache aus der Auswahl überschreibt", () => {
    const r = parseRecipeJson(JSON.stringify(suppe), { language: "en" });
    expect(r && r.ok && r.drafts[0]?.language).toBe("en");
  });
  it("jedes Rezept trägt die Warnung zum Vergleichen mit der Quelle", () => {
    for (const d of ok(JSON.stringify([suppe, brot]))) expect(d.warnings[0]).toBe(AI_JSON_WARNING);
  });
  it("Rezept ohne Namen wird gemeldet", () => {
    const [d] = ok(JSON.stringify({ "@type": "Recipe", recipeIngredient: ["1 Ei"], recipeInstructions: ["Braten."] }));
    expect(d?.warnings.join(" ")).toMatch(/keinen Namen/);
  });
});

describe("parseRecipeJson: Zutatengruppen und Abschnitte", () => {
  const teile = {
    "@type": "Recipe",
    name: "Zweiteiler",
    recipeIngredient: ["Für den Teig:", "250 g Mehl", "4 Eier - Größe M", "Für den Guss:", "100 g Puderzucker", "Salz"],
    recipeInstructions: [
      { "@type": "HowToSection", name: "Teig", itemListElement: [{ "@type": "HowToStep", text: "Verrühren." }] },
      { "@type": "HowToSection", name: "Guss", itemListElement: [{ "@type": "HowToStep", text: "Glattrühren." }] },
    ],
  };
  const [d] = ok(JSON.stringify(teile));
  it("Gruppeneinträge mit Doppelpunkt werden Gruppen, keine Zutaten", () => {
    expect(d?.ingredients.map((i) => `${i.group}|${i.name}`)).toEqual(["Für den Teig|Mehl", "Für den Teig|Eier", "Für den Guss|Puderzucker", "Für den Guss|Salz"]);
  });
  it("Hinweis hinter dem Gedankenstrich wird Hinweis", () => {
    expect(d?.ingredients[1]).toMatchObject({ amount: 4, name: "Eier", note: "Größe M" });
  });
  it("Schrittabschnitte werden Gruppen der Schritte", () => {
    expect(d?.steps).toEqual([{ text: "Verrühren.", group: "Teig" }, { text: "Glattrühren.", group: "Guss" }]);
  });
  it("Zutat mit Menge und Doppelpunkt im Namen bleibt eine Zutat", () => {
    const [x] = ok(JSON.stringify({ "@type": "Recipe", name: "X", recipeIngredient: ["2 EL Zucker: fein"], recipeInstructions: ["Mischen."] }));
    expect(x?.ingredients).toHaveLength(1);
  });
});

describe("Quelle", () => {
  it("Link und Autor aus dem JSON, ohne Link bleibt es Text", () => {
    const [a] = ok(JSON.stringify({ ...suppe, url: "https://beispiel.example/suppe", author: { "@type": "Person", name: "Erika" } }));
    expect(a?.source).toMatchObject({ kind: "web", url: "https://beispiel.example/suppe", author: "Erika" });
    const [b] = ok(JSON.stringify(suppe));
    expect(b?.source.kind).toBe("text");
    expect(b?.source.url).toBeUndefined();
  });
  it("keine Bild-Links als Fremdanfrage: nur Text wird gelesen", () => {
    const [d] = ok(JSON.stringify({ ...suppe, image: ["https://beispiel.example/a.jpg"] }));
    expect(JSON.stringify(d)).not.toContain("a.jpg");
  });
});

describe("Anweisung für die KI", () => {
  const block = /```json\n([\s\S]*?)```/.exec(AI_IMPORT_PROMPT)?.[1] ?? "";
  it("das Beispiel in der Anweisung lässt sich einlesen", () => {
    expect(block.length).toBeGreaterThan(100);
    const [d] = ok(AI_IMPORT_PROMPT);
    expect(d).toMatchObject({ title: "Beispielkuchen", servings: 12, language: "de" });
    expect(d?.times).toMatchObject({ prepMinutes: 20, cookMinutes: 50, totalMinutes: 70 });
    expect(d?.categories).toEqual(["Kuchen"]);
    expect(d?.ingredients.map((i) => `${i.group}|${i.amount ?? ""} ${i.unit ?? ""} ${i.name}`.replace(/\s+/g, " "))).toEqual([
      "Für den Teig|250 g Mehl",
      "Für den Teig|200 g Zucker",
      "Für den Teig|4 Eier",
      "Für den Guss|100 g Puderzucker",
      "Für den Guss|2 el Zitronensaft",
    ]);
    expect(d?.steps.map((s) => s.group)).toEqual(["Teig", "Teig", "Guss"]);
    expect(d?.source).toMatchObject({ url: "https://beispiel.example/kuchen", author: "Beispielautorin" });
  });
  it("nennt die wichtigsten Regeln", () => {
    for (const k of ["schema.org/Recipe", "recipeIngredient", "recipeInstructions", "HowToSection", "Erfinde nichts", "ISO 8601", "Doppelpunkt"]) expect(AI_IMPORT_PROMPT).toContain(k);
  });
  it("kein Rezepttext mit Anweisung: Die Anweisung selbst lässt sich nur als ein Rezept lesen", () => {
    expect(findRecipeNodes(JSON.parse(block))).toHaveLength(1);
    expect(extractJsonText(block)).not.toBeNull();
  });
});
