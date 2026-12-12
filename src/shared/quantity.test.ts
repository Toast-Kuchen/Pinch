import { describe, expect, it } from "vitest";
import { formatAmount, formatQuantity, parseIngredientLine, parseNumber, parseQuantityPrefix } from "./quantity.js";
import { convertAmount, normalizeUnit, prettifyQuantity } from "./units.js";

describe("parseNumber", () => {
  it.each([
    ["1", 1], ["1,5", 1.5], ["1.5", 1.5], ["1/2", 0.5], ["1 1/2", 1.5], ["½", 0.5], ["1½", 1.5], ["2 ¼", 2.25],
  ])("%s -> %s", (s, n) => expect(parseNumber(s)).toBeCloseTo(n as number, 5));
  it("lehnt Unsinn ab", () => {
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("1/0")).toBeNull();
  });
});

describe("parseQuantityPrefix", () => {
  it("erkennt Bereiche", () => {
    expect(parseQuantityPrefix("2-3 EL Öl")).toMatchObject({ amount: 2, amountMax: 3, rest: "EL Öl" });
    expect(parseQuantityPrefix("1 bis 2 Zwiebeln")).toMatchObject({ amount: 1, amountMax: 2 });
  });
  it("erkennt angeklebte Einheiten", () => {
    expect(parseQuantityPrefix("500ml Milch")).toMatchObject({ amount: 500, rest: "ml Milch" });
  });
  it("ohne Menge", () => {
    expect(parseQuantityPrefix("Salz").amount).toBeNull();
  });
});

describe("parseIngredientLine", () => {
  it("einfache Zeile", () => {
    expect(parseIngredientLine("200 g Mehl")).toMatchObject({ amount: 200, unit: "g", name: "Mehl" });
  });
  it("Hinweis nach Komma", () => {
    expect(parseIngredientLine("100 g Butter, weich")).toMatchObject({ amount: 100, unit: "g", name: "Butter", note: "weich" });
  });
  it("Esslöffel, Bruch", () => {
    expect(parseIngredientLine("1/2 TL Zimt")).toMatchObject({ amount: 0.5, unit: "tl", name: "Zimt" });
    expect(parseIngredientLine("2 EL Olivenöl")).toMatchObject({ amount: 2, unit: "el", name: "Olivenöl" });
  });
  it("ohne Einheit (Stückzahl)", () => {
    expect(parseIngredientLine("3 Eier")).toMatchObject({ amount: 3, unit: null, name: "Eier" });
    expect(parseIngredientLine("1 Ei")).toMatchObject({ amount: 1, unit: null, name: "Ei" });
  });
  it("ohne Menge", () => {
    expect(parseIngredientLine("Salz, Pfeffer")).toMatchObject({ amount: null, unit: null, name: "Salz, Pfeffer" });
  });
  it("eine Prise / a pinch of", () => {
    expect(parseIngredientLine("eine Prise Salz")).toMatchObject({ amount: 1, unit: "prise", name: "Salz" });
    expect(parseIngredientLine("a pinch of salt")).toMatchObject({ amount: 1, unit: "prise", name: "salt" });
  });
  it("englische Einheiten", () => {
    expect(parseIngredientLine("1 1/2 cups of flour")).toMatchObject({ amount: 1.5, unit: "cup", name: "flour" });
    expect(parseIngredientLine("2 tbsp olive oil")).toMatchObject({ amount: 2, unit: "el", name: "olive oil" });
  });
  it("Klammer als Hinweis, Bereich", () => {
    expect(parseIngredientLine("2-3 Knoblauchzehen (gepresst)")).toMatchObject({ amount: 2, amountMax: 3, name: "Knoblauchzehen", note: "gepresst" });
  });
  it("unbekanntes Wort wird nicht als Einheit gedeutet", () => {
    expect(parseIngredientLine("2 Äpfel")).toMatchObject({ amount: 2, unit: null, name: "Äpfel" });
  });
  it("Aufzählungszeichen", () => {
    expect(parseIngredientLine("• 250 ml Sahne")).toMatchObject({ amount: 250, unit: "ml", name: "Sahne" });
  });
});

describe("formatAmount / formatQuantity", () => {
  it.each([[0.5, "½"], [1.5, "1 ½"], [2, "2"], [0.333, "⅓"], [2.25, "2 ¼"], [1.43, "1,43"], [250, "250"], [12.45, "12,5"]])(
    "%s -> %s",
    (n, s) => expect(formatAmount(n as number)).toBe(s),
  );
  it("Menge mit Einheit und Bereich", () => {
    expect(formatQuantity({ amount: 2, amountMax: 3, unit: "el" })).toBe("2–3 EL");
    expect(formatQuantity({ amount: 1.5, unit: "kg" })).toBe("1 ½ kg");
    expect(formatQuantity({ amount: null, unit: null })).toBe("");
  });
});

describe("units", () => {
  it("Normalisierung", () => {
    expect(normalizeUnit("Esslöffel")).toBe("el");
    expect(normalizeUnit("TBSP.")).toBe("el");
    expect(normalizeUnit("Eier")).toBeNull();
  });
  it("Umrechnung", () => {
    expect(convertAmount(1, "kg", "g")).toBe(1000);
    expect(convertAmount(2, "el", "tl")).toBe(6);
    expect(convertAmount(1, "g", "ml")).toBeNull();
  });
  it("prettify", () => {
    expect(prettifyQuantity(1500, "g")).toEqual({ amount: 1.5, unit: "kg" });
    expect(prettifyQuantity(0.25, "kg")).toEqual({ amount: 250, unit: "g" });
    expect(prettifyQuantity(0.5, "l")).toEqual({ amount: 500, unit: "ml" });
  });
});

describe("parseIngredientLine – Hinweis hinter Gedankenstrich", () => {
  it("trennt Name und Hinweis, auch wenn der Hinweis ein Komma enthält", () => {
    expect(parseIngredientLine("150 ml Olivenöl - von guter, mild-fruchtiger Qualität")).toMatchObject({
      amount: 150,
      unit: "ml",
      name: "Olivenöl",
      note: "von guter, mild-fruchtiger Qualität",
    });
  });
  it("Bereiche mit Gedankenstrich bleiben Mengen", () => {
    expect(parseIngredientLine("50 - 60 g Pinienkerne - je nach Packung")).toMatchObject({
      amount: 50,
      amountMax: 60,
      unit: "g",
      name: "Pinienkerne",
      note: "je nach Packung",
    });
  });
  it("Bindestriche in Namen bleiben", () => {
    expect(parseIngredientLine("1 Bund Soja-Sprossen")).toMatchObject({ name: "Soja-Sprossen" });
  });
});

describe("parseIngredientLine – Tabellenzeilen aus Backseiten", () => {
  it("Dezimalzahl mit direkt angehängter Einheit („9,8g“) ist eine Menge", () => {
    expect(parseIngredientLine("9,8g Anstellgut")).toMatchObject({ amount: 9.8, unit: "g", name: "Anstellgut" });
    expect(parseIngredientLine("0,5kg Mehl")).toMatchObject({ amount: 0.5, unit: "kg", name: "Mehl" });
  });
  it("Temperatur und Prozent am Zeilenende werden zum Hinweis, nicht zum Namen", () => {
    expect(parseIngredientLine("50 g Wasser 50 °C 17 %")).toMatchObject({ amount: 50, unit: "g", name: "Wasser", note: "50 °C" });
    expect(parseIngredientLine("30 g Mehl 20°C")).toMatchObject({ amount: 30, unit: "g", name: "Mehl", note: "20 °C" });
  });
  it("Zeile ohne Menge mit Temperatur bleibt Zutat ohne Menge", () => {
    expect(parseIngredientLine("gesamter Vorteig 20 °C")).toMatchObject({ amount: null, name: "gesamter Vorteig", note: "20 °C" });
  });
  it("Temperatur und vorhandener Hinweis werden zusammengeführt", () => {
    const p = parseIngredientLine("5 g Hefe - frisch 5 °C");
    expect(p.name).toBe("Hefe");
    expect(p.note).toContain("frisch");
    expect(p.note).toContain("5 °C");
  });
  it("Zahlen im Namen ohne Gradzeichen bleiben erhalten", () => {
    expect(parseIngredientLine("20 g Anstellgut TA 200")).toMatchObject({ name: "Anstellgut TA 200" });
  });
});
