import { describe, expect, it } from "vitest";
import { MIN_OCR_CONF, ocrUsable, pagesLabel, cleanScanText, pageText, pagesText, type TextPart } from "./pdftext.js";

/** Teil mit Schriftgröße 10 an Position (x, y) */
const t = (str: string, x: number, y: number, w = str.length * 5, h = 10): TextPart => ({ str, x, y, w, h });

describe("PDF-Text aus Textteilen", () => {
  it("ordnet Teile zu Zeilen (oben nach unten, links nach rechts), unabhängig von der Reihenfolge", () => {
    const text = pageText([t("Quark", 60, 700), t("500 g", 10, 700), t("Eier", 60, 688), t("3", 10, 688)]);
    expect(text).toBe("500 g Quark\n3 Eier");
  });

  it("setzt Teile ohne Lücke zusammen und fügt bei Lücke ein Leerzeichen ein", () => {
    // „Käse“ + „kuchen“ liegen direkt nebeneinander (Wort), „Käsekuchen“ und „mit“ haben eine Lücke
    const text = pageText([t("Käse", 10, 700, 20), t("kuchen", 30, 700, 30), t("mit", 70, 700, 15), t("Quark", 90, 700, 25)]);
    expect(text).toBe("Käsekuchen mit Quark");
  });

  it("macht bei größerem Zeilenabstand eine Leerzeile (Absatz)", () => {
    const text = pageText([t("Zutaten", 10, 700), t("500 g Quark", 10, 686), t("Zubereitung", 10, 650), t("Alles verrühren.", 10, 636)]);
    expect(text).toBe("Zutaten\n500 g Quark\n\nZubereitung\nAlles verrühren.");
  });

  it("lässt leere Teile weg und fasst Leerraum zusammen", () => {
    expect(pageText([t("  ", 10, 700), t("Mehl   und\tZucker", 10, 690)])).toBe("Mehl und Zucker");
    expect(pageText([])).toBe("");
  });

  it("verbindet mehrere Seiten mit einer Leerzeile und überspringt leere Seiten", () => {
    expect(pagesText([[t("Seite eins", 10, 700)], [], [t("Seite zwei", 10, 700)]])).toBe("Seite eins\n\nSeite zwei");
  });
});

describe("Erkannten Text aufräumen", () => {
  it("vereinheitlicht Zeilenenden und Leerraum, begrenzt Leerzeilen", () => {
    expect(cleanScanText("Käsekuchen \r\n\r\n\r\n\r\nZutaten:  \n 500 g   Quark\n")).toBe("Käsekuchen\n\nZutaten:\n500 g Quark");
  });

  it("verbindet am Zeilenende getrennte Wörter, aber keine Aufzählungsstriche", () => {
    expect(cleanScanText("Alles gut verrüh-\nren und Zuberei-\ntung beachten")).toBe("Alles gut verrühren und Zubereitung beachten");
    expect(cleanScanText("Zutaten -\nEier")).toBe("Zutaten -\nEier");
    expect(cleanScanText("Schritt 1-\n2 Eier")).toBe("Schritt 1-\n2 Eier");
  });

  it("entfernt Symbolzeichen aus Icon-Schriften und unsichtbare Zeichen", () => {
    // U+E001/U+F0C9 liegen im Private-Use-Bereich (Icon-Schriften von Webseiten), U+200B ist ein unsichtbares Leerzeichen
    expect(cleanScanText("Der Foodblog für\n\ue001\ue002\neinfache Rezepte, \uf0c9\n\ud83c\udf5d Nudeln\u200b mit Soße \ufffd")).toBe("Der Foodblog für\n\neinfache Rezepte,\n\ud83c\udf5d Nudeln mit Soße");
  });

  it("macht aus Seitenumbrüchen eine Leerzeile und entfernt weiche Trennstriche", () => {
    expect(cleanScanText("Scho\u00adkolade\fSeite 2")).toBe("Schokolade\n\nSeite 2");
  });
});

describe("ocrUsable / pagesLabel", () => {
  it("Druckschrift ja, Zeichensalat aus Fotos oder Handschrift nein", () => {
    expect(ocrUsable({ conf: 93, text: "200 g Mehl\n1 Ei" })).toBe(true);
    expect(ocrUsable({ conf: 29, text: ">\" Y g \\ Ü SS | NK Zutaten Wasser" })).toBe(false);
    expect(ocrUsable({ conf: 90, text: "1 2 3 | ~ x" })).toBe(false);
    expect(MIN_OCR_CONF).toBeGreaterThan(32);
    expect(MIN_OCR_CONF).toBeLessThan(90);
  });
  it("Seitenangabe", () => {
    expect(pagesLabel([3])).toBe("Seite 3");
    expect(pagesLabel([3, 5, 7])).toBe("Seiten 3, 5 und 7");
  });
});

describe("PDF-Text mit zwei Spalten", () => {
  it("liest erst die linke, dann die rechte Spalte, wenn beide aus mehreren Zeilen bestehen", () => {
    // links eine Tabelle, rechts nummerierte Schritte; beide mit deutlichem Abstand
    const left = [["50 g", "Mehl"], ["30 g", "Wasser"], ["2 g", "Salz"], ["1 g", "Hefe"]];
    const right = ["1 Alles abwiegen und", "gut vermischen.", "2 Eine Stunde ruhen.", "3 Formen und backen.", "4 Abkühlen lassen."];
    const parts: TextPart[] = [
      ...left.flatMap(([a, b], i) => [t(a as string, 10, 700 - i * 14, 25), t(b as string, 60, 700 - i * 14, 35)]),
      // Schritte haben eigene Abstände (Absätze), nur die ersten beiden Zeilen liegen zufällig auf Höhe der Tabelle
      ...right.map((s, i) => t(s, 300, [700, 686, 640, 600, 560][i] as number, 120)),
    ];
    const text = pageText(parts);
    expect(text.indexOf("Hefe")).toBeLessThan(text.indexOf("1 Alles"));
    expect(text).toContain("50 g Mehl");
    expect(text.split("\n").some((l) => /Mehl.*Alles|Alles.*Mehl/.test(l))).toBe(false);
  });
});
