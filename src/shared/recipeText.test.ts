import { describe, expect, it } from "vitest";
import { cleanOcrText, parseDurationText, parseRecipeText, splitSteps } from "./recipeText.js";
import { detectLanguage } from "./lang.js";

const DE = `
OMAS APFELKUCHEN
Ein saftiger Kuchen für den Sonntag.
Portionen: 12
Zubereitungszeit: 20 Min.
Backzeit: 1 Std. 5 Min.

Zutaten
Für den Teig:
250 g Mehl
200 g Zucker
4 Eier
1 Prise Salz
100 g Butter, weich
Für den Belag:
1 kg Äpfel
2 EL Zitronensaft

Zubereitung
1. Den Ofen auf 180 °C vorheizen.
2. Butter und Zucker schaumig rühren, die Eier einzeln
unterrühren.
3. Mehl und Salz untermischen und den Teig in eine Form geben.
4. Äpfel schälen, schneiden und auf dem Teig verteilen. 55 Minuten backen.
`;

const EN = `Classic Pancakes
Serves 4
Prep time: 10 minutes
Cook time: 15 minutes

Ingredients
1 1/2 cups all-purpose flour
2 tbsp sugar
1 cup milk
1 egg
a pinch of salt

Instructions
Whisk the flour, sugar and salt in a bowl.
Add the milk and the egg and mix until smooth.

Heat a pan and cook the pancakes until golden brown.`;

describe("parseRecipeText – Deutsch", () => {
  const d = parseRecipeText(DE);
  it("Titel (Großschreibung bereinigt), Portionen, Zeiten", () => {
    expect(d.title).toBe("Omas Apfelkuchen");
    expect(d.servings).toBe(12);
    expect(d.times.prepMinutes).toBe(20);
    expect(d.times.cookMinutes).toBe(65);
    expect(d.language).toBe("de");
  });
  it("Zutaten mit Gruppen", () => {
    expect(d.ingredients).toHaveLength(7);
    expect(d.ingredients[0]).toMatchObject({ amount: 250, unit: "g", name: "Mehl", group: "Für den Teig" });
    expect(d.ingredients[4]).toMatchObject({ name: "Butter", note: "weich" });
    expect(d.ingredients[5]).toMatchObject({ amount: 1, unit: "kg", name: "Äpfel", group: "Für den Belag" });
  });
  it("Schritte (nummeriert, Zeilenumbrüche zusammengeführt)", () => {
    expect(d.steps).toHaveLength(4);
    expect(d.steps[1]?.text).toBe("Butter und Zucker schaumig rühren, die Eier einzeln unterrühren.");
  });
  it("Beschreibung und Konfidenz", () => {
    expect(d.description).toBe("Ein saftiger Kuchen für den Sonntag.");
    expect(d.confidence).toBeGreaterThan(0.8);
    expect(d.warnings).toEqual([]);
  });
});

describe("parseRecipeText – Englisch", () => {
  const d = parseRecipeText(EN);
  it("Struktur", () => {
    expect(d.title).toBe("Classic Pancakes");
    expect(d.servings).toBe(4);
    expect(d.times).toMatchObject({ prepMinutes: 10, cookMinutes: 15 });
    expect(d.language).toBe("en");
    expect(d.ingredients.map((i) => i.name)).toEqual(["all-purpose flour", "sugar", "milk", "egg", "salt"]);
    expect(d.ingredients[0]).toMatchObject({ amount: 1.5, unit: "cup" });
    expect(d.steps).toHaveLength(2);
  });
});

describe("parseRecipeText – ohne Überschriften / Randfälle", () => {
  it("schätzt Zutaten und Schritte", () => {
    const d = parseRecipeText("Schneller Quark\n200 g Quark\n1 EL Honig\nQuark und Honig verrühren. Servieren.");
    expect(d.title).toBe("Schneller Quark");
    expect(d.ingredients).toHaveLength(2);
    expect(d.steps.length).toBeGreaterThan(0);
    expect(d.warnings.some((w) => w.includes("Überschriften"))).toBe(true);
  });
  it("leerer Text liefert Warnungen statt Fehler", () => {
    const d = parseRecipeText("");
    expect(d.title).toBe("");
    expect(d.warnings.length).toBeGreaterThanOrEqual(3);
  });
  it("französische Überschriften", () => {
    const d = parseRecipeText("Crêpes\nIngrédients\n250 g farine\n3 oeufs\nPréparation\nMélanger la farine et les oeufs.\nCuire dans une poêle.");
    expect(d.ingredients).toHaveLength(2);
    expect(d.steps.length).toBeGreaterThanOrEqual(1);
  });
});

describe("Hilfsfunktionen", () => {
  it("cleanOcrText löst Silbentrennung auf", () => {
    expect(cleanOcrText("Im Back-\nofen backen")).toBe("Im Backofen backen");
  });
  it("Dauer", () => {
    expect(parseDurationText("1 Std. 30 Min.")).toBe(90);
    expect(parseDurationText("45 min")).toBe(45);
    expect(parseDurationText("2 hours")).toBe(120);
    expect(parseDurationText("n/a")).toBeNull();
  });
  it("splitSteps: Absätze", () => {
    expect(splitSteps(["Erst das.", "Dann das.", "", "Zuletzt dies."])).toEqual(["Erst das. Dann das.", "Zuletzt dies."]);
  });
  it("Spracherkennung", () => {
    expect(detectLanguage("Das Mehl mit dem Zucker und den Eiern verrühren und dann backen")).toBe("de");
    expect(detectLanguage("Mix the flour with the sugar and add the eggs then bake in the oven")).toBe("en");
    expect(detectLanguage("xyz")).toBe("und");
  });
});
