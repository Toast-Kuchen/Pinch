import { describe, expect, it } from "vitest";
import type { Ingredient, RecipeDoc, Step, TranslationDoc } from "@rezept/shared";
import { pdfFileName, recipePdf, recipePdfBlocks } from "../src/lib/recipePdf.js";

const ing = (id: string, name: string, amount: number | null, unit: string | null, extra: Partial<Ingredient> = {}): Ingredient => ({ id, name, amount, unit, ...extra });
const step = (id: string, text: string, group?: string): Step => ({ id, text, ...(group ? { group } : {}) });

// erfundenes Rezept
const recipe = (over: Partial<RecipeDoc> = {}): RecipeDoc =>
  ({
    _id: "recipe:r1",
    type: "recipe",
    title: "Zitronen-Mohnkuchen",
    description: "Saftig und frisch.",
    language: "de",
    categoryIds: [],
    favorite: false,
    servings: 8,
    times: { prepMinutes: 25, cookMinutes: 50 },
    ingredients: [
      ing("i1", "Mehl", 200, "g", { group: "Teig" }),
      ing("i2", "Mohn", 30, "g", { group: "Teig", note: "gemahlen" }),
      ing("i3", "Zitronen", 2, null, { group: "Guss" }),
      ing("i4", "Puderzucker", 100, "g", { group: "Guss" }),
      ing("i5", "Salz", 1, "Prise"),
    ],
    steps: [step("s1", "Teig rühren.", "Teig"), step("s2", "Guss anrühren.", "Guss"), step("s3", "Backen und glasieren.")],
    source: { kind: "manual" },
    coverImageId: null,
    imageIds: [],
    notes: "Hält sich 3 Tage.",
    ...over,
  }) as RecipeDoc;

describe("recipePdfBlocks", () => {
  it("Titel, Portionen, Zeiten, Beschreibung, Abschnitte, Notizen", () => {
    const b = recipePdfBlocks(recipe(), 8, null);
    expect(b[0]).toEqual({ kind: "title", text: "Zitronen-Mohnkuchen" });
    expect(b[1]).toEqual({ kind: "meta", text: "Portionen: 8   ·   Vorbereitung: 25 Min.   ·   Kochen/Backen: 50 Min." });
    const heads = b.filter((x) => x.kind === "heading").map((x) => (x as { text: string }).text);
    expect(heads).toEqual(["Zutaten", "Teig", "Guss", "Zubereitung", "Teig", "Guss", "Notizen"]);
  });

  it("rechnet Mengen auf die gewählten Portionen um, das Original bleibt", () => {
    const r = recipe();
    const b = recipePdfBlocks(r, 16, null);
    const items = b.filter((x) => x.kind === "item") as { label: string; text: string }[];
    expect(items[0]).toEqual({ kind: "item", label: "400 g", text: "Mehl" });
    expect(items[1]?.text).toBe("Mohn, gemahlen");
    expect(r.ingredients[0]?.amount).toBe(200);
  });

  it("ein Eintrag ohne Abschnitt nach einem Abschnitt bekommt eine Trennlinie (Zutaten und Schritte)", () => {
    const b = recipePdfBlocks(recipe(), 8, null);
    const kinds = b.map((x) => x.kind);
    const iSalt = b.findIndex((x) => x.kind === "item" && (x as { text: string }).text === "Salz");
    expect(kinds[iSalt - 1]).toBe("rule");
    const iStep3 = b.findIndex((x) => x.kind === "step" && (x as { no: number }).no === 3);
    expect(kinds[iStep3 - 1]).toBe("rule");
    expect(kinds.filter((k) => k === "rule")).toHaveLength(2);
  });

  it("ohne Abschnitte keine Trennlinie, ohne Beschreibung/Notizen/Quelle keine leeren Blöcke", () => {
    const r = recipe({
      description: "",
      notes: "",
      times: {},
      servings: null,
      ingredients: [ing("a", "Wasser", 1, "l")],
      steps: [step("x", "Kochen.")],
    });
    const b = recipePdfBlocks(r, null, null);
    expect(b.map((x) => x.kind)).toEqual(["title", "heading", "item", "heading", "step"]);
  });

  it("nimmt bei einer Übersetzung deren Texte und Abschnittsnamen", () => {
    const tr = {
      type: "translation", recipeId: "recipe:r1", lang: "en", title: "Lemon poppy seed cake", description: "Juicy.",
      ingredients: [{ id: "i1", name: "Flour" }, { id: "i2", name: "Poppy seeds", note: "ground" }],
      steps: [{ id: "s1", text: "Mix." }], notes: "Keeps 3 days.", groups: { Teig: "Dough" }, auto: false,
    } as unknown as TranslationDoc;
    const b = recipePdfBlocks(recipe(), 8, tr);
    expect(b[0]).toEqual({ kind: "title", text: "Lemon poppy seed cake" });
    expect(b.some((x) => x.kind === "heading" && (x as { text: string }).text === "Dough")).toBe(true);
    expect(b.some((x) => x.kind === "item" && (x as { text: string }).text === "Poppy seeds, ground")).toBe(true);
    expect(b.some((x) => x.kind === "paragraph" && (x as { text: string }).text === "Keeps 3 days.")).toBe(true);
  });

  it("Quelle erscheint nur bei einem Link", () => {
    const withUrl = recipePdfBlocks(recipe({ source: { kind: "web", url: "https://example.org/k", title: "Beispielblog", author: "A. Muster" } }), 8, null);
    expect(withUrl[withUrl.length - 1]).toEqual({ kind: "small", text: "Quelle: Beispielblog (A. Muster)" });
    const none = recipePdfBlocks(recipe({ source: { kind: "photo" } }), 8, null);
    expect(none.some((x) => x.kind === "small")).toBe(false);
  });
});

describe("recipePdf", () => {
  it("erzeugt ein PDF, das mit %PDF beginnt und den Titel in den Eigenschaften trägt", () => {
    const bytes = recipePdf(recipe(), 8, null);
    const s = Array.from(bytes, (c) => String.fromCharCode(c)).join("");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s).toContain("/Title <feff");
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it("verträgt ein leeres Rezept", () => {
    const bytes = recipePdf(recipe({ title: "", ingredients: [], steps: [], description: "", notes: "", times: {}, servings: null }), null, null);
    expect(bytes.length).toBeGreaterThan(300);
  });
});

describe("pdfFileName", () => {
  it("behält Buchstaben, Ziffern, Leerzeichen und . _ -", () => {
    expect(pdfFileName("Zitronen-Mohnkuchen")).toBe("Zitronen-Mohnkuchen.pdf");
    expect(pdfFileName("Käsekuchen Nr. 2_neu")).toBe("Käsekuchen Nr. 2_neu.pdf");
  });
  it("entfernt Sonderzeichen und kürzt", () => {
    expect(pdfFileName("Omas „Bester“ Kuchen & Co. (1/2)")).toBe("Omas Bester Kuchen Co. 1 2.pdf");
    expect(pdfFileName("x".repeat(200)).length).toBe(84);
  });
  it("fällt auf „Rezept“ zurück", () => {
    expect(pdfFileName("")).toBe("Rezept.pdf");
    expect(pdfFileName("???")).toBe("Rezept.pdf");
  });
});
