import { describe, expect, it } from "vitest";
import type { PlanEntryDoc, PlanSlot } from "./model.js";
import {
  SLOTS, addDays, cleanPlanDraft, entriesForSlot, entriesInRange, entriesOfWeek, formatDay, formatDayFull, formatDayShort, formatWeekRange,
  groupWeek, isDateKey, isPlanSlot, isoWeek, nextSortKey, resolveEntry, slotLabel, startOfWeek, toDateKey, todayKey, weekDays, weekLabel, weekdayIndex,
} from "./plan.js";

const entry = (id: string, date: string, slot: PlanSlot, sortKey: number, extra: Partial<PlanEntryDoc> = {}): PlanEntryDoc => ({
  _id: `plan:${id}`, type: "plan", date, slot, title: id, sortKey, schemaVersion: 1, createdAt: `2026-12-01T00:00:0${sortKey}Z`, updatedAt: "", updatedBy: "d", ...extra,
});

describe("Tage", () => {
  it("erkennt nur echte Kalendertage", () => {
    expect(isDateKey("2026-12-14")).toBe(true);
    expect(isDateKey("2028-02-29")).toBe(true); // Schaltjahr
    expect(isDateKey("2027-02-29")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("2026-04-31")).toBe(false);
    expect(isDateKey("14.12.2026")).toBe(false);
    expect(isDateKey("2026-1-5")).toBe(false);
    expect(isDateKey(20261214)).toBe(false);
  });

  it("rechnet über Monats-, Jahres- und Zeitumstellungsgrenzen", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    // Zeitumstellung (28.03.2027 und 31.10.2027): immer genau ein Kalendertag
    expect(addDays("2027-03-27", 1)).toBe("2027-03-28");
    expect(addDays("2027-03-28", 1)).toBe("2027-03-29");
    expect(addDays("2027-10-30", 1)).toBe("2027-10-31");
    expect(addDays("2027-10-31", 1)).toBe("2027-11-01");
    expect(addDays("2026-12-14", 365)).toBe("2027-12-14");
  });

  it("nimmt den Kalendertag der Ortszeit, nicht den UTC-Tag", () => {
    expect(toDateKey(new Date(2026, 11, 14, 0, 30))).toBe("2026-12-14");
    expect(toDateKey(new Date(2026, 11, 14, 23, 59))).toBe("2026-12-14");
    expect(todayKey(new Date(2027, 0, 1, 0, 5))).toBe("2027-01-01");
  });

  it("zählt Wochentage ab Montag", () => {
    expect(weekdayIndex("2026-12-14")).toBe(0); // Montag
    expect(weekdayIndex("2026-12-13")).toBe(6); // Sonntag
    expect(weekdayIndex("2026-12-19")).toBe(5); // Samstag
  });

  it("findet Montag und die sieben Tage der Woche", () => {
    expect(startOfWeek("2026-12-14")).toBe("2026-12-14");
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07"); // Sonntag gehört zur Woche davor
    expect(startOfWeek("2026-12-17")).toBe("2026-12-14");
    expect(weekDays("2026-12-30")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  });

  it("bestimmt die Kalenderwoche nach ISO 8601", () => {
    expect(isoWeek("2026-12-14")).toEqual({ year: 2026, week: 51 });
    expect(isoWeek("2026-12-13")).toEqual({ year: 2026, week: 50 });
    expect(isoWeek("2025-12-29")).toEqual({ year: 2026, week: 1 }); // Dezember, aber Woche 1 des nächsten Jahres
    expect(isoWeek("2026-01-01")).toEqual({ year: 2026, week: 1 });
    expect(isoWeek("2026-12-28")).toEqual({ year: 2026, week: 53 });
    expect(isoWeek("2027-01-03")).toEqual({ year: 2026, week: 53 });
    expect(isoWeek("2027-01-04")).toEqual({ year: 2027, week: 1 });
    expect(isoWeek("2024-12-30")).toEqual({ year: 2025, week: 1 });
    expect(weekLabel("2026-12-16")).toBe("KW 51");
  });

  it("schreibt Tage und Wochen auf Deutsch", () => {
    expect(formatDay("2026-12-14")).toBe("Montag, 14. Dezember");
    expect(formatDay("2027-03-03")).toBe("Mittwoch, 3. März");
    expect(formatDayShort("2026-12-05")).toBe("05.12.");
    expect(formatDayFull("2026-12-05")).toBe("Sa, 05.12.2026");
    expect(formatWeekRange("2026-12-16")).toBe("14.–20. Dezember 2026");
    expect(formatWeekRange("2026-12-30")).toBe("28. Dez. 2026 – 3. Jan. 2027");
    expect(formatWeekRange("2027-03-31")).toBe("29. März – 4. Apr. 2027");
    expect(formatWeekRange("2026-11-30")).toBe("30. Nov. – 6. Dez. 2026");
  });

  it("wirft bei einem ungültigen Tag", () => {
    expect(() => addDays("kaputt", 1)).toThrow();
    expect(() => weekDays("2026-02-30")).toThrow();
  });
});

describe("Mahlzeiten", () => {
  it("kennt Frühstück, Mittag und Abend in dieser Reihenfolge", () => {
    expect(SLOTS.map((s) => s.label)).toEqual(["Frühstück", "Mittag", "Abend"]);
    expect(slotLabel("abend")).toBe("Abend");
    expect(isPlanSlot("mittag")).toBe(true);
    expect(isPlanSlot("nachmittag")).toBe(false);
    expect(isPlanSlot(null)).toBe(false);
  });
});

describe("Einträge", () => {
  const all = [
    entry("c", "2026-12-14", "mittag", 2),
    entry("a", "2026-12-14", "mittag", 1),
    entry("b", "2026-12-14", "abend", 1),
    entry("x", "2026-12-21", "mittag", 1),
    entry("y", "2026-12-13", "abend", 1),
  ];

  it("sortiert die Einträge einer Mahlzeit nach Reihenfolge", () => {
    expect(entriesForSlot(all, "2026-12-14", "mittag").map((e) => e.title)).toEqual(["a", "c"]);
    expect(entriesForSlot(all, "2026-12-14", "fruehstueck")).toEqual([]);
  });

  it("bei gleicher Reihenfolge entscheidet die Anlegezeit", () => {
    const two = [entry("neu", "2026-12-14", "abend", 1, { createdAt: "2026-12-05T10:00:00Z" }), entry("alt", "2026-12-14", "abend", 1, { createdAt: "2026-12-01T10:00:00Z" })];
    expect(entriesForSlot(two, "2026-12-14", "abend").map((e) => e.title)).toEqual(["alt", "neu"]);
  });

  it("gruppiert eine Woche: sieben Tage mit je drei Mahlzeiten, auch leere", () => {
    const week = groupWeek(all, "2026-12-16");
    expect(week.map((d) => d.date)).toEqual(weekDays("2026-12-14"));
    expect(week.every((d) => d.slots.map((s) => s.slot).join() === "fruehstueck,mittag,abend")).toBe(true);
    expect(week[0]?.slots[1]?.entries.map((e) => e.title)).toEqual(["a", "c"]);
    expect(week[0]?.slots[2]?.entries.map((e) => e.title)).toEqual(["b"]);
    expect(week[6]?.slots.every((s) => s.entries.length === 0)).toBe(true);
  });

  it("wählt Einträge einer Woche und eines Zeitraums, Grenzen eingeschlossen", () => {
    expect(entriesOfWeek(all, "2026-12-18").map((e) => e.title).sort()).toEqual(["a", "b", "c"]);
    expect(entriesInRange(all, "2026-12-13", "2026-12-14").map((e) => e.title).sort()).toEqual(["a", "b", "c", "y"]);
  });

  it("stellt neue Einträge ans Ende der Mahlzeit", () => {
    expect(nextSortKey(all, "2026-12-14", "mittag")).toBe(3);
    expect(nextSortKey(all, "2026-12-14", "fruehstueck")).toBe(1);
    // beim Verschieben zählt der Eintrag selbst nicht mit
    expect(nextSortKey(all, "2026-12-14", "mittag", "plan:c")).toBe(2);
  });
});

describe("Neuer Eintrag", () => {
  it("bereinigt Leerraum und lässt leere Felder weg", () => {
    expect(cleanPlanDraft({ date: "2026-12-14", slot: "abend", title: "  Kartoffel-   suppe ", note: "  " })).toEqual({
      date: "2026-12-14", slot: "abend", title: "Kartoffel- suppe",
    });
    expect(cleanPlanDraft({ date: "2026-12-14", slot: "mittag", recipeId: "recipe:1", title: "Pesto", note: " beim Metzger Wurst holen " })).toEqual({
      date: "2026-12-14", slot: "mittag", recipeId: "recipe:1", title: "Pesto", note: "beim Metzger Wurst holen",
    });
    expect(cleanPlanDraft({ date: "2026-12-14", slot: "mittag", recipeId: null, title: "Reste" })).not.toHaveProperty("recipeId");
  });

  it("meldet Fehler auf Deutsch", () => {
    expect(() => cleanPlanDraft({ date: "2026-12-14", slot: "abend", title: "   " })).toThrow("Bitte einen Namen eingeben.");
    expect(() => cleanPlanDraft({ date: "morgen", slot: "abend", title: "x" })).toThrow("Bitte einen gültigen Tag wählen.");
    expect(() => cleanPlanDraft({ date: "2026-12-14", slot: "nachts" as PlanSlot, title: "x" })).toThrow("Bitte eine Mahlzeit wählen.");
    expect(() => cleanPlanDraft({ date: "2026-12-14", slot: "abend", title: "x".repeat(121) })).toThrow("zu lang");
    expect(() => cleanPlanDraft({ date: "2026-12-14", slot: "abend", title: "x", note: "y".repeat(301) })).toThrow("zu lang");
  });
});

describe("Anzeigename", () => {
  const titles: Record<string, string> = { "recipe:1": "Pesto Rosso (neu benannt)" };
  const lookup = (id: string) => titles[id];

  it("zeigt bei einem Rezept den aktuellen Titel", () => {
    expect(resolveEntry({ recipeId: "recipe:1", title: "Pesto Rosso" }, lookup)).toEqual({ title: "Pesto Rosso (neu benannt)", isRecipe: true, missing: false });
  });

  it("zeigt bei einem gelöschten Rezept den gemerkten Namen und markiert ihn", () => {
    expect(resolveEntry({ recipeId: "recipe:2", title: "Linsensuppe" }, lookup)).toEqual({ title: "Linsensuppe", isRecipe: true, missing: true });
  });

  it("ein freies Gericht ist nie „fehlend“", () => {
    expect(resolveEntry({ title: "Reste vom Sonntag" }, lookup)).toEqual({ title: "Reste vom Sonntag", isRecipe: false, missing: false });
  });
});
