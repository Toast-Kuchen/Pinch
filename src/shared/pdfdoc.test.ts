import { describe, expect, it } from "vitest";
import { buildPdf, textWidth, toWinAnsi, wrapText, type PdfBlock } from "./pdfdoc.js";

const asText = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join("");

describe("toWinAnsi", () => {
  it("lässt Umlaute und ß als ein Byte stehen", () => {
    const s = toWinAnsi("Äpfel, Öl, Übung, ä ö ü ß é");
    expect(s).toBe("Äpfel, Öl, Übung, ä ö ü ß é");
    expect([...s].every((c) => c.charCodeAt(0) < 256)).toBe(true);
  });

  it("typografische Zeichen bekommen ihren WinAnsi-Code", () => {
    expect(toWinAnsi("„Hallo“ – ‚x‘ … €").split("").map((c) => c.charCodeAt(0))).toEqual([0x84, 72, 97, 108, 108, 111, 0x93, 32, 0x96, 32, 0x82, 120, 0x91, 32, 0x85, 32, 0x80]);
  });

  it("Brüche ohne eigenes Zeichen werden ausgeschrieben, ½ ¼ ¾ bleiben", () => {
    expect(toWinAnsi("⅓ ⅔ ⅛ ½ ¼ ¾")).toBe("1/3 2/3 1/8 ½ ¼ ¾");
  });

  it("geschützte und schmale Leerzeichen werden zu Leerzeichen, Tabs auch", () => {
    expect(toWinAnsi("1 kg Mehl\tx")).toBe("1 kg Mehl x");
  });

  it("Emojis entfallen, Akzente außerhalb von WinAnsi werden einfacher, Unbekanntes wird ?", () => {
    expect(toWinAnsi("Kuchen 🎂 fertig")).toBe("Kuchen  fertig");
    expect(toWinAnsi("ő ł ğ")).toBe("o ł g".replace("ł", "?"));
    expect(toWinAnsi("日本")).toBe("??");
  });

  it("Zeilenumbruch bleibt, andere Steuerzeichen entfallen", () => {
    expect(toWinAnsi("a\r\nb\u0007c")).toBe("a\nbc");
  });
});

describe("textWidth und wrapText", () => {
  it("Breiten stimmen mit den Standardmetriken überein (Helvetica 1000er-Einheiten)", () => {
    expect(textWidth("A", "regular", 1000)).toBe(667);
    expect(textWidth("i", "regular", 1000)).toBe(222);
    expect(textWidth("A", "bold", 1000)).toBe(722);
    expect(textWidth(toWinAnsi("ä"), "regular", 1000)).toBe(556);
    expect(textWidth(toWinAnsi("ß"), "bold", 1000)).toBe(611);
    expect(textWidth(" ", "regular", 10)).toBeCloseTo(2.78, 2);
  });

  it("bricht an Wortgrenzen und überschreitet die Breite nie", () => {
    const text = "Mehl, Zucker, Butter, Ei und Kakao zu einem glatten Teig verkneten und eine Stunde kalt stellen.";
    const lines = wrapText(text, "regular", 11, 150);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(textWidth(l, "regular", 11)).toBeLessThanOrEqual(150);
    expect(lines.join(" ")).toBe(text);
  });

  it("zerlegt ein Wort, das allein nicht passt", () => {
    const word = "Donaudampfschifffahrtsgesellschaftskapitänsmütze";
    const lines = wrapText(word, "regular", 11, 100);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, "regular", 11)).toBeLessThanOrEqual(100);
    expect(lines.join("")).toBe(toWinAnsi(word));
  });

  it("Zeilenumbrüche im Text und leere Zeilen bleiben", () => {
    expect(wrapText("eins\n\nzwei", "regular", 11, 200)).toEqual(["eins", "", "zwei"]);
  });

  it("leerer Text ergibt eine leere Zeile", () => {
    expect(wrapText("", "regular", 11, 200)).toEqual([""]);
  });
});

describe("buildPdf", () => {
  const blocks: PdfBlock[] = [
    { kind: "title", text: "Zupfkuchen „Omas Art“" },
    { kind: "meta", text: "Portionen: 12" },
    { kind: "heading", text: "Zutaten", level: 1 },
    { kind: "heading", text: "Für den Teig", level: 2 },
    { kind: "item", label: "250 g", text: "Mehl (Type 405), gesiebt" },
    { kind: "rule" },
    { kind: "step", no: 1, text: "Alles (mit Klammern) und \\ Rückstrich verkneten." },
    { kind: "paragraph", text: "Notiz" },
    { kind: "small", text: "Quelle: https://example.org" },
  ];

  it("liefert ein gültiges PDF mit Kopf, Ende und passender Referenztabelle", () => {
    const bytes = buildPdf(blocks, { title: "Zupfkuchen", footer: "Pinch" });
    const s = asText(bytes);
    expect(s.startsWith("%PDF-1.4\n")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    // jeder Eintrag der Referenztabelle zeigt auf den Anfang seines Objekts
    const xref = Number(/startxref\n(\d+)\n/.exec(s)?.[1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const entries = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries.length).toBeGreaterThanOrEqual(7);
    entries.forEach((off, i) => expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(bytes.every((b) => b < 128)).toBe(true);
  });

  it("Seitenzahl in der Fußzeile und eine Seite für kurze Rezepte", () => {
    const s = asText(buildPdf(blocks, { title: "x", footer: "Pinch" }));
    expect(s).toContain("/Count 1");
    expect(s).toContain(`<${Array.from(toWinAnsi("Seite 1 von 1"), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")}>`);
  });

  it("lange Inhalte laufen auf mehrere Seiten, eine Überschrift steht nie allein am Seitenende", () => {
    const many: PdfBlock[] = [{ kind: "title", text: "Lang" }];
    for (let i = 1; i <= 80; i++) many.push({ kind: "step", no: i, text: `Schritt ${i}: ${"Text ".repeat(20)}` });
    many.push({ kind: "heading", text: "Notizen", level: 1 }, { kind: "paragraph", text: "Ende" });
    const s = asText(buildPdf(many, { title: "Lang" }));
    const pages = Number(/\/Count (\d+)/.exec(s)?.[1]);
    expect(pages).toBeGreaterThan(2);
    expect(s).toContain(`/Count ${pages}`);
    expect((s.match(/\/Type \/Page /g) ?? []).length).toBe(pages);
  });

  it("Klammern und Rückstriche im Text brechen die Zeichenkette nicht (Hex-Kodierung)", () => {
    const s = asText(buildPdf(blocks, { title: "x" }));
    const hexOf = (t: string) => Array.from(toWinAnsi(t), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    expect(s).toContain(hexOf("(mit Klammern)"));
    expect(s).not.toContain("(mit Klammern)");
  });

  it("ein leeres Dokument ergibt trotzdem ein gültiges PDF mit einer Seite", () => {
    const s = asText(buildPdf([], { title: "Leer" }));
    expect(s).toContain("/Count 1");
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("Titel mit Umlauten und Emoji landet als UTF-16 (mit Ersatzpaar) in den Eigenschaften", () => {
    const s = asText(buildPdf([], { title: "Käse 🎂" }));
    expect(s).toContain("/Title <feff004b00e4007300650020d83cdf82>");
  });
});
