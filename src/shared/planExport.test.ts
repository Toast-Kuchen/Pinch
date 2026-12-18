import { describe, expect, it } from "vitest";
import type { PlanEntryDoc, PlanSlot } from "./model.js";
import { planAsText, planPdf, planPdfBlocks, planPdfFileName, planPdfTitle, planWeekView } from "./planExport.js";

// Alle Namen sind erfunden.
const entry = (id: string, date: string, slot: PlanSlot, sortKey: number, extra: Partial<PlanEntryDoc> = {}): PlanEntryDoc => ({
  _id: `plan:${id}`, type: "plan", date, slot, title: id, sortKey, schemaVersion: 1, createdAt: `2026-12-01T00:00:0${sortKey}Z`, updatedAt: "", updatedBy: "d", ...extra,
});

const titles: Record<string, string> = { "recipe:r1": "Kürbissuppe mit Ingwer", "recipe:r2": "Linsen-Dal" };
const recipeTitle = (id: string) => titles[id];

// Woche vom Montag 14.12.2026 bis Sonntag 20.12.2026
const plan: PlanEntryDoc[] = [
  entry("Müsli mit Obst", "2026-12-14", "fruehstueck", 1),
  entry("Kürbissuppe (alter Name)", "2026-12-14", "abend", 1, { recipeId: "recipe:r1", note: "Gäste, doppelte Menge" }),
  entry("Brot und Käse", "2026-12-14", "abend", 2),
  entry("Linsen-Dal", "2026-12-18", "mittag", 1, { recipeId: "recipe:r2" }),
  entry("Gelöschtes Gericht", "2026-12-18", "abend", 1, { recipeId: "recipe:weg" }),
  entry("Pizza", "2026-12-21", "abend", 1), // nächste Woche
  entry("Eintopf", "2026-12-13", "abend", 1), // Woche davor
];

describe("planWeekView", () => {
  it("nimmt alle sieben Tage und nur die Gerichte dieser Woche", () => {
    const v = planWeekView(plan, "2026-12-14", recipeTitle);
    expect(v.days.map((d) => d.date)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(v.count).toBe(5);
    expect(v.heading).toBe("Essensplan KW 51");
    expect(v.range).toBe("14.–20. Dezember 2026");
  });

  it("zeigt bei einem Rezept den aktuellen Titel, bei einem fehlenden Rezept den gemerkten Namen", () => {
    const v = planWeekView(plan, "2026-12-14", recipeTitle);
    const mon = v.days[0]!;
    expect(mon.meals.map((m) => m.label)).toEqual(["Frühstück", "Abend"]);
    expect(mon.meals[1]!.dishes).toEqual([
      { title: "Kürbissuppe mit Ingwer", note: "Gäste, doppelte Menge" },
      { title: "Brot und Käse", note: "" },
    ]);
    expect(v.days[4]!.meals[1]!.dishes[0]!.title).toBe("Gelöschtes Gericht");
  });

  it("liefert für jeden Tag der Woche dasselbe", () => {
    const a = planWeekView(plan, "2026-12-14", recipeTitle);
    expect(planWeekView(plan, "2026-12-17", recipeTitle)).toEqual(a);
    expect(planWeekView(plan, "2026-12-20", recipeTitle)).toEqual(a);
  });

  it("hält die Reihenfolge innerhalb einer Mahlzeit nach sortKey", () => {
    const e = [entry("Zweites", "2026-12-15", "mittag", 2), entry("Erstes", "2026-12-15", "mittag", 1)];
    const v = planWeekView(e, "2026-12-15", recipeTitle);
    expect(v.days[1]!.meals[0]!.dishes.map((d) => d.title)).toEqual(["Erstes", "Zweites"]);
  });
});

describe("planAsText", () => {
  it("schreibt Woche, Tage und Mahlzeiten", () => {
    const t = planAsText(plan, "2026-12-16", recipeTitle);
    expect(t).toBe(
      [
        "Essensplan KW 51 (14.–20. Dezember 2026)",
        "",
        "Montag, 14. Dezember",
        "Frühstück: Müsli mit Obst",
        "Abend: Kürbissuppe mit Ingwer (Gäste, doppelte Menge)",
        "Abend: Brot und Käse",
        "",
        "Dienstag, 15. Dezember",
        "Nichts geplant",
        "",
        "Mittwoch, 16. Dezember",
        "Nichts geplant",
        "",
        "Donnerstag, 17. Dezember",
        "Nichts geplant",
        "",
        "Freitag, 18. Dezember",
        "Mittag: Linsen-Dal",
        "Abend: Gelöschtes Gericht",
        "",
        "Samstag, 19. Dezember",
        "Nichts geplant",
        "",
        "Sonntag, 20. Dezember",
        "Nichts geplant",
      ].join("\n"),
    );
  });

  it("nennt auch eine leere Woche", () => {
    const t = planAsText([], "2026-12-14", recipeTitle);
    expect(t.split("\n")[0]).toBe("Essensplan KW 51 (14.–20. Dezember 2026)");
    expect(t.match(/Nichts geplant/g)).toHaveLength(7);
  });

  it("behandelt den Jahreswechsel (KW 53 von 2026 reicht bis in den Januar 2027)", () => {
    const e = [entry("Silvesterraclette", "2026-12-31", "abend", 1), entry("Neujahrsbrunch", "2027-01-01", "mittag", 1)];
    const t = planAsText(e, "2026-12-30", recipeTitle);
    expect(t.split("\n")[0]).toBe("Essensplan KW 53 (28. Dez. 2026 – 3. Jan. 2027)");
    expect(t).toContain("Donnerstag, 31. Dezember\nAbend: Silvesterraclette");
    expect(t).toContain("Freitag, 1. Januar\nMittag: Neujahrsbrunch");
  });
});

describe("planPdfBlocks", () => {
  it("baut Titel, Zeile mit Woche und Anzahl, je Tag eine Überschrift", () => {
    const b = planPdfBlocks(plan, "2026-12-14", recipeTitle);
    expect(b[0]).toEqual({ kind: "title", text: "Essensplan" });
    expect(b[1]).toEqual({ kind: "meta", text: "KW 51   ·   14.–20. Dezember 2026   ·   5 Gerichte" });
    expect(b.filter((x) => x.kind === "heading").map((x) => (x as { text: string }).text)).toEqual([
      "Montag, 14. Dezember", "Dienstag, 15. Dezember", "Mittwoch, 16. Dezember", "Donnerstag, 17. Dezember",
      "Freitag, 18. Dezember", "Samstag, 19. Dezember", "Sonntag, 20. Dezember",
    ]);
  });

  it("setzt den Mahlzeitnamen nur vor das erste Gericht einer Mahlzeit", () => {
    const b = planPdfBlocks(plan, "2026-12-14", recipeTitle);
    const items = b.filter((x) => x.kind === "item") as { label: string; text: string }[];
    expect(items.slice(0, 3)).toEqual([
      { kind: "item", label: "Frühstück", text: "Müsli mit Obst" },
      { kind: "item", label: "Abend", text: "Kürbissuppe mit Ingwer (Gäste, doppelte Menge)" },
      { kind: "item", label: "", text: "Brot und Käse" },
    ]);
    expect(b.filter((x) => x.kind === "small")).toHaveLength(5); // fünf Tage ohne Gericht
  });
});

describe("planPdf", () => {
  const asString = (bytes: Uint8Array) => Array.from(bytes, (c) => String.fromCharCode(c)).join("");

  it("erzeugt ein einseitiges, rein ASCII-kodiertes PDF mit Umlauten und ß", () => {
    const e = [entry("Süßkartoffel-Möhren-Püree ✨", "2026-12-14", "mittag", 1), entry("Käsespätzle", "2026-12-15", "abend", 1)];
    const bytes = planPdf(e, "2026-12-14", recipeTitle);
    const s = asString(bytes);
    expect(s.startsWith("%PDF-1.")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    for (const c of bytes) expect(c).toBeLessThan(128);
    expect(s).toContain("/Count 1");
  });

  it("passt eine volle Woche mit 21 Gerichten auf eine Seite", () => {
    const full: PlanEntryDoc[] = [];
    for (let d = 14; d <= 20; d++) for (const s of ["fruehstueck", "mittag", "abend"] as PlanSlot[]) full.push(entry(`Gericht ${d} ${s}`, `2026-12-${d}`, s, 1));
    expect(asString(planPdf(full, "2026-12-14", recipeTitle))).toContain("/Count 1");
  });

  it("läuft bei sehr vielen Gerichten auf mehrere Seiten, ohne zu scheitern", () => {
    const many: PlanEntryDoc[] = [];
    for (let i = 0; i < 120; i++) many.push(entry(`Gericht Nummer ${i} mit einem etwas längeren Namen, der in der Spalte umbrechen muss, weil er so lang ist`, "2026-12-16", "abend", i + 1));
    const s = asString(planPdf(many, "2026-12-14", recipeTitle));
    expect(/\/Count ([2-9]|\d\d)/.test(s)).toBe(true);
  });

  it("erzeugt auch für eine leere Woche ein PDF", () => {
    expect(asString(planPdf([], "2026-12-14", recipeTitle))).toContain("/Count 1");
  });
});

describe("Titel und Dateiname", () => {
  it("nennt Kalenderwoche und ISO-Jahr", () => {
    expect(planPdfTitle("2026-12-18")).toBe("Essensplan KW 51 2026");
    expect(planPdfFileName("2026-12-18")).toBe("Essensplan KW 51 2026.pdf");
    // 29.12.2025 gehört zur Woche 1 von 2026
    expect(planPdfFileName("2025-12-29")).toBe("Essensplan KW 1 2026.pdf");
    expect(planPdfFileName("2026-12-31")).toBe("Essensplan KW 53 2026.pdf");
  });

  it("enthält nur Buchstaben, Ziffern, Leerzeichen und den Punkt", () => {
    expect(/^[\p{L}\p{N} .]+$/u.test(planPdfFileName("2026-03-02"))).toBe(true);
  });
});
