import { describe, expect, it } from "vitest";
import { layoutText, type LayoutWord } from "./layout.js";

/** Zeilenhöhe der Testwörter; Zeilenabstand 40, Wortabstand 10, Breite 12 je Zeichen */
const H = 19;
const word = (s: string, x: number, y: number, conf = 95): LayoutWord => ({ s, x0: x, x1: x + s.length * 12, y0: y, y1: y + H, conf });

/** Text als Wörter von x aus in einer Zeile */
function line(text: string, x: number, y: number, conf = 95): LayoutWord[] {
  const out: LayoutWord[] = [];
  let cx = x;
  for (const w of text.split(" ")) {
    out.push(word(w, cx, y, conf));
    cx += w.length * 12 + 10;
  }
  return out;
}

/** Tabellenzeile: Zellen an festen x-Positionen (Menge | Name | Temperatur | Prozent) */
const tableRow = (y: number, amount: string, name: string, temp: string, pct: string): LayoutWord[] => [
  ...line(amount, 100, y),
  ...line(name, 200, y),
  ...line(temp, 520, y),
  ...line(pct, 640, y),
];

/** Rechte Spalte mit eigenen Zeilen (Schritte), beginnt bei x = 900 */
const steps = (ys: [number, string][]): LayoutWord[] => ys.flatMap(([y, t]) => line(t, 900, y));

describe("layoutText: Spalten", () => {
  it("liest erst die Tabelle links, dann die Schritte rechts", () => {
    const words = [
      ...tableRow(100, "50 g", "Mehl", "20 °C", "50 %"),
      ...tableRow(140, "30 g", "Wasser", "30 °C", "30 %"),
      ...tableRow(180, "2 g", "Salz", "20 °C", "2 %"),
      ...tableRow(220, "1 g", "Hefe", "5 °C", "1 %"),
      ...steps([
        [100, "1 Alle Zutaten in eine"],
        [140, "Schüssel wiegen."],
        [230, "2 Zu einem Teig kneten."],
        [320, "3 Zwei Stunden ruhen lassen."],
        [410, "4 Backen bis zur Bräune."],
      ]),
    ];
    const r = layoutText(words);
    expect(r).not.toBeNull();
    expect(r!.columns).toBe(1);
    const lines = r!.text.split("\n");
    // Tabellenzeilen bleiben zusammen (Zellen derselben Zeile sind keine Spalten) und stehen vor den Schritten
    expect(lines.slice(0, 4)).toEqual(["50 g Mehl 20 °C 50 %", "30 g Wasser 30 °C 30 %", "2 g Salz 20 °C 2 %", "1 g Hefe 5 °C 1 %"]);
    expect(lines).toContain("1 Alle Zutaten in eine");
    expect(lines.indexOf("1 Alle Zutaten in eine")).toBeGreaterThan(4);
    expect(lines.some((l) => /Mehl.*Zutaten|Zutaten.*Mehl/.test(l))).toBe(false);
    expect(r!.text.indexOf("4 Backen")).toBeGreaterThan(r!.text.indexOf("3 Zwei"));
  });

  it("zerlegt eine reine Tabelle nicht in Spalten", () => {
    const words = [
      ...tableRow(100, "50 g", "Mehl", "20 °C", "50 %"),
      ...tableRow(140, "30 g", "Wasser", "30 °C", "30 %"),
      ...tableRow(180, "2 g", "Salz", "20 °C", "2 %"),
      ...tableRow(220, "1 g", "Hefe", "5 °C", "1 %"),
    ];
    expect(layoutText(words)).toBeNull();
  });

  it("einspaltiger Text bleibt unverändert (null: die Quelle liefert den Text)", () => {
    const words = ["Dies ist ein langer Absatz mit vielen Wörtern", "und er läuft über mehrere Zeilen hinweg", "ohne dass irgendwo eine Spalte entsteht", "weil alle Zeilen gleich breit sind.", "Noch eine Zeile zum Auffüllen des Textes"].flatMap((t, i) =>
      line(t, 100, 100 + i * 40),
    );
    expect(layoutText(words)).toBeNull();
  });

  it("zu wenig Wörter für eine Entscheidung: null", () => {
    expect(layoutText(line("Nur eine kurze Zeile", 100, 100))).toBeNull();
  });

  it("Teilrezepte bleiben in der Reihenfolge Überschrift, Tabelle, Schritte, nächste Überschrift", () => {
    const words = [
      ...line("TEIL A", 100, 100),
      ...tableRow(220, "50 g", "Mehl", "20 °C", "50 %"),
      ...tableRow(260, "30 g", "Wasser", "30 °C", "30 %"),
      ...tableRow(300, "2 g", "Salz", "20 °C", "2 %"),
      ...steps([
        [220, "1 Erster Schritt eins"],
        [300, "2 Zweiter Schritt zwei"],
        [400, "3 Dritter Schritt drei"],
        [500, "4 Vierter Schritt vier"],
      ]),
      ...line("TEIL B", 100, 700),
      ...tableRow(820, "10 g", "Zucker", "20 °C", "10 %"),
      ...tableRow(860, "20 g", "Butter", "5 °C", "20 %"),
      ...tableRow(900, "5 g", "Hefe", "5 °C", "5 %"),
      ...steps([
        [820, "1 Fünfter Schritt eins"],
        [900, "2 Sechster Schritt zwei"],
        [1000, "3 Siebter Schritt drei"],
        [1100, "4 Achter Schritt vier"],
      ]),
    ];
    const t = layoutText(words)!.text;
    const order = ["TEIL A", "Mehl", "Salz", "Erster Schritt", "Vierter Schritt", "TEIL B", "Zucker", "Hefe", "Fünfter Schritt", "Achter Schritt"].map((k) => t.indexOf(k));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("die rechte Spalte läuft nach dem Ende der Tabelle weiter, auch über einen größeren Absatz hinweg", () => {
    const words = [
      ...tableRow(100, "50 g", "Mehl", "20 °C", "50 %"),
      ...tableRow(140, "30 g", "Wasser", "30 °C", "30 %"),
      ...tableRow(180, "2 g", "Salz", "20 °C", "2 %"),
      // Zwischenräume von mehr als drei Zeilenhöhen: die Spalte rechts gehört trotzdem noch zur Tabelle links
      ...steps([
        [100, "1 Alles abwiegen und"],
        [140, "gut vermischen."],
        [270, "2 Dreißig Minuten ruhen."],
        [400, "3 Formen und backen."],
        [530, "4 Abkühlen lassen."],
      ]),
    ];
    const t = layoutText(words)!.text;
    expect(t.indexOf("Salz")).toBeLessThan(t.indexOf("1 Alles"));
    expect(t.indexOf("1 Alles")).toBeLessThan(t.indexOf("4 Abkühlen"));
    expect(t).toMatch(/2 Dreißig Minuten ruhen\.\n(?:\n)?3 Formen/);
  });
});

describe("layoutText: Rauschen", () => {
  const paragraph = ["Dies ist ein Absatz mit genug Text", "damit die Seite einen Inhalt hat und", "wir sehen können, dass er erhalten bleibt", "obwohl links davon Zeichensalat steht.", "Noch eine letzte Zeile am Ende."];
  const junk = (): LayoutWord[] =>
    Array.from({ length: 10 }, (_, i) => word(["SS", "Ve", "x", "ES", "A", "NO", "N", "ID", "AM", "Fr"][i] as string, 100 + (i % 3) * 40, 100 + i * 20, 30 + (i % 4) * 10));

  it("entfernt Zeichensalat aus Fotos links neben dem Text", () => {
    const words = [...junk(), ...paragraph.flatMap((t, i) => line(t, 600, 100 + i * 40))];
    const r = layoutText(words)!;
    expect(r.noise).toBeGreaterThanOrEqual(8);
    expect(r.text).toContain("Dies ist ein Absatz mit genug Text");
    expect(r.text).not.toMatch(/\bSS\b|\bVe\b|\bNO\b/);
  });

  it("behält echte Wörter mit der Sicherheit 0 mitten in einer guten Zeile", () => {
    const row = [...line("3", 600, 300), word("Mit", 640, 300, 0), word("einer", 700, 300, 0), ...line("Abdeckhaube zudecken", 790, 300)];
    const words = [...junk(), ...paragraph.flatMap((t, i) => line(t, 600, 100 + i * 40)), ...row];
    const t = layoutText(words)!.text;
    expect(t).toContain("3 Mit einer Abdeckhaube zudecken");
  });

  it("verwirft überlagerte Geisterwörter und winzige Unterstreichungsreste, die längere Lesart gewinnt", () => {
    const ghost: LayoutWord[] = [
      { s: "9,89", x0: 600, x1: 640, y0: 300, y1: 300 + H, conf: 49 },
      { s: "‚59", x0: 615, x1: 655, y0: 300, y1: 300 + H, conf: 65 },
      ...line("Roggenanstellgut TA 200", 670, 300),
      { s: "#099", x0: 700, x1: 740, y0: 300, y1: 300 + H, conf: 42 },
      // Unterstreichung: winzig, unsicher
      { s: "nn", x0: 600, x1: 640, y0: 322, y1: 325, conf: 2 },
    ];
    const words = [...junk(), ...paragraph.flatMap((t, i) => line(t, 600, 100 + i * 40)), ...ghost];
    const t = layoutText(words)!.text;
    expect(t).toContain("9,89 Roggenanstellgut TA 200");
    expect(t).not.toContain("‚59");
    expect(t).not.toContain("#099");
    expect(t).not.toMatch(/\bnn\b/);
  });
});
