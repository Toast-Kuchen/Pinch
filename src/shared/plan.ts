/**
 * Essensplan: reine Funktionen für Tage, Wochen und Einträge (ohne Datenbank, ohne Browser).
 *
 * Ein Tag ist ein Text „JJJJ-MM-TT“ (Kalendertag ohne Uhrzeit und ohne Zeitzone). Gerechnet wird
 * in UTC auf dem Kalenderdatum, damit Sommer-/Winterzeit nie einen Tag verschiebt. Wochen beginnen
 * am Montag; die Kalenderwoche folgt ISO 8601 (Woche mit dem ersten Donnerstag des Jahres ist Woche 1).
 */
import type { PlanEntryDoc, PlanSlot } from "./model.js";

export const SLOTS: readonly { id: PlanSlot; label: string }[] = [
  { id: "fruehstueck", label: "Frühstück" },
  { id: "mittag", label: "Mittag" },
  { id: "abend", label: "Abend" },
];

export const SLOT_IDS: readonly PlanSlot[] = SLOTS.map((s) => s.id);

export const TITLE_MAX = 120;
export const NOTE_MAX = 300;

export function isPlanSlot(x: unknown): x is PlanSlot {
  return typeof x === "string" && (SLOT_IDS as readonly string[]).includes(x);
}

export function slotLabel(slot: PlanSlot): string {
  return SLOTS.find((s) => s.id === slot)?.label ?? slot;
}

const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const WEEKDAYS_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MONTHS_SHORT = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."];

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

interface Ymd {
  y: number;
  m: number;
  d: number;
}

function parseKey(key: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  // Ungültige Tage (30. Februar) werden von Date verschoben; dann stimmen die Teile nicht mehr
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

function fromUtc(t: Date): string {
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Ist das ein echter Kalendertag im Format JJJJ-MM-TT? */
export function isDateKey(key: unknown): key is string {
  return typeof key === "string" && parseKey(key) !== null;
}

/** Kalendertag nach der Ortszeit des Geräts (nicht nach UTC, sonst wäre „heute“ nachts falsch). */
export function toDateKey(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const todayKey = (now: Date = new Date()): string => toDateKey(now);

function need(key: string): Ymd {
  const p = parseKey(key);
  if (!p) throw new Error(`Ungültiger Tag: ${key}`);
  return p;
}

export function addDays(key: string, n: number): string {
  const p = need(key);
  return fromUtc(new Date(Date.UTC(p.y, p.m - 1, p.d + n)));
}

/** 0 = Montag … 6 = Sonntag */
export function weekdayIndex(key: string): number {
  const p = need(key);
  const js = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); // 0 = Sonntag
  return (js + 6) % 7;
}

/** Montag der Woche, in der der Tag liegt */
export function startOfWeek(key: string): string {
  return addDays(key, -weekdayIndex(key));
}

/** Die sieben Tage (Montag bis Sonntag) der Woche, in der der Tag liegt */
export function weekDays(key: string): string[] {
  const start = startOfWeek(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Kalenderwoche nach ISO 8601 (das Jahr kann vom Kalenderjahr abweichen, z. B. 29.12.2025 = Woche 1 von 2026) */
export function isoWeek(key: string): { year: number; week: number } {
  const p = need(key);
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3); // Donnerstag derselben Woche
  const year = t.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = (jan4.getUTCDay() + 6) % 7;
  const firstThursday = new Date(Date.UTC(year, 0, 4 - jan4Day + 3));
  const week = 1 + Math.round((t.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return { year, week };
}

/** „KW 51“ */
export function weekLabel(key: string): string {
  return `KW ${isoWeek(key).week}`;
}

export function weekdayName(key: string): string {
  return WEEKDAYS[weekdayIndex(key)] as string;
}

export function weekdayShort(key: string): string {
  return WEEKDAYS_SHORT[weekdayIndex(key)] as string;
}

/** „Montag, 14. Dezember“ */
export function formatDay(key: string): string {
  const p = need(key);
  return `${weekdayName(key)}, ${p.d}. ${MONTHS[p.m - 1]}`;
}

/** „14.12.“ */
export function formatDayShort(key: string): string {
  const p = need(key);
  return `${pad(p.d)}.${pad(p.m)}.`;
}

/** „Mo, 14.12.2026“ (für Auswahlen und Meldungen) */
export function formatDayFull(key: string): string {
  const p = need(key);
  return `${weekdayShort(key)}, ${pad(p.d)}.${pad(p.m)}.${p.y}`;
}

/** „14.–20. Dezember 2026“ bzw. „28. Dez. – 3. Jan. 2027“ */
export function formatWeekRange(key: string): string {
  const days = weekDays(key);
  const a = need(days[0] as string);
  const b = need(days[6] as string);
  if (a.y === b.y && a.m === b.m) return `${a.d}.–${b.d}. ${MONTHS[a.m - 1]} ${a.y}`;
  const left = `${a.d}. ${MONTHS_SHORT[a.m - 1]}${a.y !== b.y ? ` ${a.y}` : ""}`;
  return `${left} – ${b.d}. ${MONTHS_SHORT[b.m - 1]} ${b.y}`;
}

// ---------------------------------------------------------------------------
// Einträge

/** Einträge einer Mahlzeit an einem Tag in Reihenfolge */
export function entriesForSlot(entries: readonly PlanEntryDoc[], date: string, slot: PlanSlot): PlanEntryDoc[] {
  return entries
    .filter((e) => e.date === date && e.slot === slot)
    .sort((a, b) => a.sortKey - b.sortKey || a.createdAt.localeCompare(b.createdAt) || a._id.localeCompare(b._id));
}

/** Alle Einträge der Woche, gruppiert nach Tag und Mahlzeit (jeder Tag und jede Mahlzeit ist vorhanden, auch leer) */
export function groupWeek(entries: readonly PlanEntryDoc[], anyDayOfWeek: string): { date: string; slots: { slot: PlanSlot; entries: PlanEntryDoc[] }[] }[] {
  return weekDays(anyDayOfWeek).map((date) => ({
    date,
    slots: SLOTS.map((s) => ({ slot: s.id, entries: entriesForSlot(entries, date, s.id) })),
  }));
}

/** Einträge im Zeitraum (beide Grenzen eingeschlossen) */
export function entriesInRange(entries: readonly PlanEntryDoc[], from: string, to: string): PlanEntryDoc[] {
  return entries.filter((e) => e.date >= from && e.date <= to);
}

export function entriesOfWeek(entries: readonly PlanEntryDoc[], anyDayOfWeek: string): PlanEntryDoc[] {
  const days = weekDays(anyDayOfWeek);
  return entriesInRange(entries, days[0] as string, days[6] as string);
}

/** Sortierschlüssel, der einen Eintrag ans Ende der Mahlzeit stellt */
export function nextSortKey(entries: readonly PlanEntryDoc[], date: string, slot: PlanSlot, exceptId?: string): number {
  let max = 0;
  for (const e of entries) if (e.date === date && e.slot === slot && e._id !== exceptId) max = Math.max(max, e.sortKey);
  return max + 1;
}

export interface PlanDraft {
  date: string;
  slot: PlanSlot;
  recipeId?: string | null;
  title: string;
  note?: string | null;
}

export interface CleanPlanDraft {
  date: string;
  slot: PlanSlot;
  recipeId?: string;
  title: string;
  note?: string;
}

/** Prüft und bereinigt einen neuen Eintrag; wirft eine verständliche deutsche Meldung. */
export function cleanPlanDraft(d: PlanDraft): CleanPlanDraft {
  if (!isDateKey(d.date)) throw new Error("Bitte einen gültigen Tag wählen.");
  if (!isPlanSlot(d.slot)) throw new Error("Bitte eine Mahlzeit wählen.");
  const title = d.title.replace(/\s+/g, " ").trim();
  if (!title) throw new Error("Bitte einen Namen eingeben.");
  if (title.length > TITLE_MAX) throw new Error(`Der Name ist zu lang (höchstens ${TITLE_MAX} Zeichen).`);
  const note = (d.note ?? "").trim();
  if (note.length > NOTE_MAX) throw new Error(`Der Hinweis ist zu lang (höchstens ${NOTE_MAX} Zeichen).`);
  return {
    date: d.date,
    slot: d.slot,
    ...(d.recipeId ? { recipeId: d.recipeId } : {}),
    title,
    ...(note ? { note } : {}),
  };
}

export interface ResolvedEntry {
  title: string;
  /** Eintrag zeigt auf ein Rezept der Sammlung */
  isRecipe: boolean;
  /** Das Rezept gibt es nicht mehr (gelöscht oder in der Datei nicht enthalten); angezeigt wird der gemerkte Name */
  missing: boolean;
}

/** Anzeigename: bei einem Rezept der aktuelle Titel, sonst der gemerkte Name. */
export function resolveEntry(entry: Pick<PlanEntryDoc, "recipeId" | "title">, recipeTitle: (id: string) => string | undefined): ResolvedEntry {
  if (!entry.recipeId) return { title: entry.title, isRecipe: false, missing: false };
  const t = recipeTitle(entry.recipeId);
  if (t === undefined) return { title: entry.title, isRecipe: true, missing: true };
  return { title: t, isRecipe: true, missing: false };
}

/** „3 Gerichte“ / „1 Gericht“ */
export function countLabel(n: number): string {
  return n === 1 ? "1 Gericht" : `${n} Gerichte`;
}
