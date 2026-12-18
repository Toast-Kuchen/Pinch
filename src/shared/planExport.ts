/**
 * Essensplan teilen: Text und PDF einer Woche (reine Funktionen, ohne Datenbank und ohne Browser).
 *
 * Eine Woche besteht immer aus allen sieben Tagen (Montag bis Sonntag); Tage ohne Eintrag stehen mit
 * „Nichts geplant“ da, damit man „noch nicht geplant“ von „vergessen“ unterscheiden kann. Mahlzeiten ohne
 * Eintrag entfallen. Bei einem Rezept steht der **aktuelle** Titel (wie in der Ansicht), bei einem gelöschten
 * Rezept der gemerkte Name.
 */
import type { PlanEntryDoc, PlanSlot } from "./model.js";
import { buildPdf, type PdfBlock } from "./pdfdoc.js";
import { SLOTS, countLabel, entriesForSlot, entriesOfWeek, formatDay, formatWeekRange, isoWeek, resolveEntry, startOfWeek, weekDays, weekLabel } from "./plan.js";

export interface PlanDish {
  title: string;
  /** Hinweis zum Eintrag („Gäste, doppelte Menge“), leer wenn keiner */
  note: string;
}

export interface PlanMeal {
  slot: PlanSlot;
  label: string;
  dishes: PlanDish[];
}

export interface PlanDayView {
  /** „JJJJ-MM-TT“ */
  date: string;
  /** „Montag, 14. Dezember“ */
  label: string;
  /** nur Mahlzeiten mit mindestens einem Gericht, in der Reihenfolge Frühstück, Mittag, Abend */
  meals: PlanMeal[];
}

export interface PlanWeekView {
  /** Montag der Woche */
  start: string;
  /** „Essensplan KW 51“ */
  heading: string;
  /** „14.–20. Dezember 2026“ */
  range: string;
  /** Anzahl der Gerichte in der Woche */
  count: number;
  days: PlanDayView[];
}

/** Die Woche, in der `anyDay` liegt, als Anzeigemodell. `recipeTitle` liefert den aktuellen Titel eines Rezepts. */
export function planWeekView(entries: readonly PlanEntryDoc[], anyDay: string, recipeTitle: (id: string) => string | undefined): PlanWeekView {
  const start = startOfWeek(anyDay);
  const days: PlanDayView[] = weekDays(start).map((date) => ({
    date,
    label: formatDay(date),
    meals: SLOTS.map((s) => ({
      slot: s.id,
      label: s.label,
      dishes: entriesForSlot(entries, date, s.id).map((e) => ({ title: resolveEntry(e, recipeTitle).title, note: (e.note ?? "").trim() })),
    })).filter((m) => m.dishes.length > 0),
  }));
  return {
    start,
    heading: `Essensplan ${weekLabel(start)}`,
    range: formatWeekRange(start),
    count: entriesOfWeek(entries, start).length,
    days,
  };
}

const dishText = (d: PlanDish): string => (d.note ? `${d.title} (${d.note})` : d.title);

/** Text zum Teilen (Nachrichten, Mail) oder Kopieren */
export function planAsText(entries: readonly PlanEntryDoc[], anyDay: string, recipeTitle: (id: string) => string | undefined): string {
  const v = planWeekView(entries, anyDay, recipeTitle);
  const lines: string[] = [`${v.heading} (${v.range})`];
  for (const day of v.days) {
    lines.push("", day.label);
    if (day.meals.length === 0) lines.push("Nichts geplant");
    for (const m of day.meals) for (const d of m.dishes) lines.push(`${m.label}: ${dishText(d)}`);
  }
  return lines.join("\n");
}

/** Blöcke für das PDF: Titel, Zeile mit Woche und Anzahl, je Tag eine Zwischenüberschrift mit den Mahlzeiten als Spalte links */
export function planPdfBlocks(entries: readonly PlanEntryDoc[], anyDay: string, recipeTitle: (id: string) => string | undefined): PdfBlock[] {
  const v = planWeekView(entries, anyDay, recipeTitle);
  const blocks: PdfBlock[] = [
    { kind: "title", text: "Essensplan" },
    { kind: "meta", text: [weekLabel(v.start), v.range, countLabel(v.count)].join("   ·   ") },
    { kind: "space", pt: 4 },
  ];
  for (const day of v.days) {
    blocks.push({ kind: "heading", text: day.label, level: 2 });
    if (day.meals.length === 0) blocks.push({ kind: "small", text: "Nichts geplant" });
    for (const m of day.meals) {
      m.dishes.forEach((d, i) => blocks.push({ kind: "item", label: i === 0 ? m.label : "", text: dishText(d) }));
    }
  }
  return blocks;
}

/** PDF der Woche (A4, nur Text) */
export function planPdf(entries: readonly PlanEntryDoc[], anyDay: string, recipeTitle: (id: string) => string | undefined): Uint8Array {
  return buildPdf(planPdfBlocks(entries, anyDay, recipeTitle), { title: planPdfTitle(anyDay), footer: "Pinch" });
}

/** „Essensplan KW 51 2026“ (Kalenderwoche und ISO-Jahr der Woche) */
export function planPdfTitle(anyDay: string): string {
  const w = isoWeek(startOfWeek(anyDay));
  return `Essensplan KW ${w.week} ${w.year}`;
}

/** Dateiname: nur Buchstaben, Ziffern und Leerzeichen (das Teilen-Menü ändert sonst Zeichen) */
export function planPdfFileName(anyDay: string): string {
  return `${planPdfTitle(anyDay)}.pdf`;
}
