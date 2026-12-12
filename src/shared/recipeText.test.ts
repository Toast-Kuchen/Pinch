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

// Erfundene Webseite (als PDF gedruckt oder kopiert): Navigation, Einleitung mit Zutaten-Überschrift über Fließtext,
// Rezeptkarte mit Bewertung, Kopfzeile mit Werten, Hinweise zwischen den Schritten, Nährwerte, Kommentare.
const WEB = `
Der Kochblog für Beispiele

REZEPTE SHOP ÜBER MICH

Startseite / Rezepte / Beilagen / Tomatencreme – schnell und einfach selber machen

Tomatencreme – schnell und einfach selber

machen

Eine fruchtige Creme für Brot und Pasta.

Zutaten für Tomatencreme

Die Hauptzutat sind getrocknete Tomaten. Sie schmecken intensiver als frische.

Käse, am liebsten ein kräftiger. Er gibt Würze.
Nüsse, sie machen die Creme sämig.

Für 500 g Pasta nimmst du die ganze Menge. Dazu passt Basilikum.

Ein Rezept, viele Ideen

Beilagen vegetarisch schnell

Tomatencreme – schnell und einfach selber

machen

5 Bewertungen

Sterne anklicken zum Bewerten

Eine einfache Creme für Brot, Pasta oder als Dip.

Rezept ausdrucken

ZUBEREITUNG ZEIT GESAMT PORTIONEN

10 Minuten 25 Minuten 4 Portionen

Display bleibt an

ZUTATEN

DU BENÖTIGST EINEN STABMIXER

200 g getrocknete Tomaten - Abtropfgewicht
100 g Hartkäse - ideal wäre Pecorino
50 - 60 g Walnüsse - je nach Packung
2 Knoblauchzehen
150 ml Olivenöl - mild, fruchtig

1 Prise Chili

Salz

ANLEITUNG

1. Die Nüsse ohne Fett rösten und abkühlen lassen.

2. Die Tomaten abtropfen lassen und grob schneiden. Den
Käse reiben.

1. HINWEIS: Ein starker Mixer zerkleinert den Käse gleich mit.

3. Alles pürieren, höchstens 1 Minute.

4. In ein Glas füllen und kühl stellen.

NÄHRWERTE PRO PORTION

Kalorien: 300 kcal | Fett: 25 g

WAS MEINST DU?

Hast du die Creme schon probiert? Schreib mir.

2 KOMMENTARE

Anna
9. Juni 2026 - 18:59
Schmeckt toll, danke!
ANTWORTEN >>

Tom
10. Juni 2026 - 13:02
Mit 3 Eiern gebacken? Zutaten: 200 g Mehl dazu.
`;

describe("parseRecipeText – Rezeptkarte auf Webseiten", () => {
  const d = parseRecipeText(WEB, { sourceKind: "pdf" });
  it("Titel aus der Brotkrumenzeile, nicht die erste Zeile der Seite", () => {
    expect(d.title).toBe("Tomatencreme – schnell und einfach selber machen");
  });
  it("Portionen und Zeiten aus Kopfzeile und Wertezeile", () => {
    expect(d.servings).toBe(4);
    expect(d.times).toMatchObject({ prepMinutes: 10, totalMinutes: 25 });
    expect(d.warnings).toEqual([]);
  });
  it("nur die Zutaten der Karte, nicht der Fließtext darüber", () => {
    expect(d.ingredients.map((i) => i.name)).toEqual([
      "getrocknete Tomaten",
      "Hartkäse",
      "Walnüsse",
      "Knoblauchzehen",
      "Olivenöl",
      "Chili",
      "Salz",
    ]);
    expect(d.ingredients[0]).toMatchObject({ amount: 200, unit: "g", note: "Abtropfgewicht" });
    expect(d.ingredients[2]).toMatchObject({ amount: 50, amountMax: 60, unit: "g", note: "je nach Packung" });
    expect(d.ingredients[4]).toMatchObject({ amount: 150, unit: "ml", note: "mild, fruchtig" });
    expect(d.ingredients[6]).toMatchObject({ amount: null, unit: null });
  });
  it("Schritte ohne Hinweise, Kommentare und Fußzeile", () => {
    expect(d.steps).toHaveLength(4);
    expect(d.steps[1]?.text).toBe("Die Tomaten abtropfen lassen und grob schneiden. Den Käse reiben.");
    expect(d.steps.some((s) => /hinweis|kommentar|anna|schmeckt/i.test(s.text))).toBe(false);
  });
  it("Beschreibung: Kartentext, Zubehör, Hinweis, Nährwerte; keine Bewertungszeilen oder Kommentare", () => {
    expect(d.description).toContain("Eine einfache Creme für Brot, Pasta oder als Dip.");
    expect(d.description).toContain("Du benötigst einen Stabmixer");
    expect(d.description).toContain("Hinweis: Ein starker Mixer zerkleinert den Käse gleich mit.");
    expect(d.description).toContain("Nährwerte pro Portion: Kalorien: 300 kcal | Fett: 25 g");
    expect(d.description).not.toMatch(/bewertungen|sterne anklicken|ausdrucken|kommentare|Anna|Mehl/i);
  });
  it("ohne Brotkrumenzeile: Titel über der Bewertung, Umbruch wird verbunden", () => {
    const noCrumb = WEB.replace(/^Startseite .*$/m, "Einleitung");
    expect(parseRecipeText(noCrumb).title).toBe("Tomatencreme – schnell und einfach selber machen");
  });
});

describe("parseRecipeText – Randfälle", () => {
  it("„Für 500 g Pasta“ sind keine 500 Portionen", () => {
    const d = parseRecipeText("Nudeln\n\nFür 500 g Pasta nimmst du alles.\n\nZutaten\n500 g Pasta\n2 EL Öl\n\nZubereitung\nKochen.");
    expect(d.servings).toBeNull();
  });
  it("schlichter Text mit Kommentaren am Ende: nur das Rezept zählt", () => {
    const d = parseRecipeText("Brot\n\nZutaten\n500 g Mehl\n1 TL Salz\n\nZubereitung\n1. Mischen.\n2. Backen.\n\nKommentare\n\nMax\nSuper Rezept!");
    expect(d.title).toBe("Brot");
    expect(d.steps.map((s) => s.text)).toEqual(["Mischen.", "Backen."]);
  });
  it("Kopfzeile ohne passende Werte bleibt unverändert (keine Zuordnung)", () => {
    const d = parseRecipeText("Kuchen\n\nZUBEREITUNG PORTIONEN\n\n15 Minuten\n\nZutaten\n200 g Mehl\n100 g Zucker\n\nZubereitung\n1. Backen.");
    expect(d.ingredients).toHaveLength(2);
    expect(d.servings).toBeNull();
  });
});

describe("parseRecipeText – Zeichensalat aus Bildseiten", () => {
  it("Zeilen wie „4 N A“ machen eine Überschrift über Fließtext nicht zur Zutatenliste", () => {
    const noisy = WEB.replace("Zutaten für Tomatencreme\n", "Zutaten für Tomatencreme\n\n4 N A\n2 | W\n");
    const d = parseRecipeText(noisy);
    expect(d.ingredients.map((i) => i.name)).toContain("getrocknete Tomaten");
    expect(d.ingredients).toHaveLength(7);
    expect(d.title).toBe("Tomatencreme – schnell und einfach selber machen");
  });
});
