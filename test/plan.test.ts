import { describe, expect, it } from "vitest";
import { emptyRecipe, entriesForSlot, newItemId, type PlanEntryDoc, type RecipeDoc } from "@rezept/shared";
import { findConflicts } from "../src/db/conflicts.js";
import {
  addPlanEntry, clearPlanRange, copyPlanEntry, deleteRecipe, editPlanEntry, loadAll, movePlanEntry, removePlanEntries, saveRecipe,
} from "../src/db/ops.js";
import { analyzeFile, applyPlan, buildExportFile, parseExportFile, type ExportFile } from "../src/db/transfer.js";
import { devA, devB, memDb } from "./helpers.js";

function mk(title: string): RecipeDoc {
  const r = emptyRecipe(devA.id);
  r.title = title;
  r.servings = 4;
  r.ingredients = [{ id: newItemId(), amount: 1, unit: null, name: "Zutat" }];
  return r;
}

const fileOf = async (db: ReturnType<typeof memDb>): Promise<ExportFile> => parseExportFile(JSON.stringify(await buildExportFile(db, devA)));

/** Trägt nacheinander ein und liefert den Stand wie die Oberfläche (frisch aus der Datenbank). */
async function add(db: ReturnType<typeof memDb>, draft: Parameters<typeof addPlanEntry>[1]): Promise<PlanEntryDoc> {
  return addPlanEntry(db, draft, (await loadAll(db)).plan, devA);
}

describe("Essensplan: speichern und ändern", () => {
  it("trägt Gerichte aus der Sammlung und freie Gerichte ein, in Reihenfolge je Mahlzeit", async () => {
    const db = memDb();
    const r = await saveRecipe(db, mk("Pesto Rosso"), devA);
    const a = await add(db, { date: "2026-12-14", slot: "mittag", recipeId: r._id, title: r.title });
    const b = await add(db, { date: "2026-12-14", slot: "mittag", title: "Reste vom Sonntag", note: "aufwärmen" });
    const c = await add(db, { date: "2026-12-14", slot: "abend", title: "Brot und Käse" });

    expect(a.recipeId).toBe(r._id);
    expect(b).not.toHaveProperty("recipeId");
    expect([a.sortKey, b.sortKey, c.sortKey]).toEqual([1, 2, 1]);

    const all = await loadAll(db);
    expect(all.plan).toHaveLength(3);
    expect(entriesForSlot(all.plan, "2026-12-14", "mittag").map((e) => e.title)).toEqual(["Pesto Rosso", "Reste vom Sonntag"]);
    expect(all.plan.every((e) => e.type === "plan" && e._id.startsWith("plan:"))).toBe(true);
    // der Essensplan landet nicht bei den Rezepten und umgekehrt
    expect(all.recipes).toHaveLength(1);
  });

  it("lehnt leere Namen und falsche Tage ab, ohne etwas zu schreiben", async () => {
    const db = memDb();
    await expect(add(db, { date: "2026-12-14", slot: "mittag", title: "  " })).rejects.toThrow("Bitte einen Namen eingeben.");
    await expect(add(db, { date: "2026-02-30", slot: "mittag", title: "x" })).rejects.toThrow("gültigen Tag");
    expect((await loadAll(db)).plan).toHaveLength(0);
  });

  it("ändert Namen (nur frei) und Hinweis", async () => {
    const db = memDb();
    const r = await saveRecipe(db, mk("Linsensuppe"), devA);
    const free = await add(db, { date: "2026-12-15", slot: "abend", title: "Reste" });
    const rec = await add(db, { date: "2026-12-15", slot: "mittag", recipeId: r._id, title: r.title });

    await editPlanEntry(db, free._id, { title: "  Reste vom Montag ", note: "mit Salat" }, devA);
    await editPlanEntry(db, rec._id, { title: "Anders", note: "doppelte Menge" }, devA);
    let all = await loadAll(db);
    expect(all.plan.find((e) => e._id === free._id)).toMatchObject({ title: "Reste vom Montag", note: "mit Salat" });
    // bei einem Rezepteintrag bleibt der gemerkte Titel, nur der Hinweis ändert sich
    expect(all.plan.find((e) => e._id === rec._id)).toMatchObject({ title: "Linsensuppe", note: "doppelte Menge" });

    await editPlanEntry(db, free._id, { note: "" }, devA);
    all = await loadAll(db);
    expect(all.plan.find((e) => e._id === free._id)).not.toHaveProperty("note");
    await expect(editPlanEntry(db, free._id, { title: " " }, devA)).rejects.toThrow("Bitte einen Namen eingeben.");
  });

  it("verschiebt ans Ende der neuen Mahlzeit und lässt bei gleichem Ziel alles, wie es ist", async () => {
    const db = memDb();
    const a = await add(db, { date: "2026-12-14", slot: "mittag", title: "A" });
    await add(db, { date: "2026-12-16", slot: "abend", title: "B" });
    await add(db, { date: "2026-12-16", slot: "abend", title: "C" });

    const rev = (await db.get(a._id))._rev;
    await movePlanEntry(db, a._id, "2026-12-14", "mittag", (await loadAll(db)).plan, devA);
    expect((await db.get(a._id))._rev).toBe(rev); // keine unnötige neue Fassung

    await movePlanEntry(db, a._id, "2026-12-16", "abend", (await loadAll(db)).plan, devA);
    const all = await loadAll(db);
    expect(entriesForSlot(all.plan, "2026-12-16", "abend").map((e) => e.title)).toEqual(["B", "C", "A"]);
    expect(entriesForSlot(all.plan, "2026-12-14", "mittag")).toEqual([]);
    await expect(movePlanEntry(db, a._id, "gestern", "abend", all.plan, devA)).rejects.toThrow("gültigen Tag");
  });

  it("kopiert auf einen anderen Tag, das Original bleibt", async () => {
    const db = memDb();
    const r = await saveRecipe(db, mk("Kürbissuppe"), devA);
    const a = await add(db, { date: "2026-12-14", slot: "mittag", recipeId: r._id, title: r.title, note: "scharf" });
    const copy = await copyPlanEntry(db, a, "2026-12-17", "abend", (await loadAll(db)).plan, devA);
    expect(copy._id).not.toBe(a._id);
    const all = await loadAll(db);
    expect(all.plan).toHaveLength(2);
    expect(all.plan.find((e) => e._id === copy._id)).toMatchObject({ date: "2026-12-17", slot: "abend", recipeId: r._id, title: "Kürbissuppe", note: "scharf" });
    expect(all.plan.find((e) => e._id === a._id)).toMatchObject({ date: "2026-12-14", slot: "mittag" });
  });

  it("entfernt einzelne Einträge und leert eine Woche, andere Wochen bleiben", async () => {
    const db = memDb();
    const a = await add(db, { date: "2026-12-13", slot: "abend", title: "Sonntag davor" });
    await add(db, { date: "2026-12-14", slot: "mittag", title: "Mo" });
    await add(db, { date: "2026-12-20", slot: "abend", title: "So" });
    await add(db, { date: "2026-12-21", slot: "mittag", title: "Mo danach" });

    expect(await clearPlanRange(db, "2026-12-14", "2026-12-20", (await loadAll(db)).plan)).toBe(2);
    expect((await loadAll(db)).plan.map((e) => e.title).sort()).toEqual(["Mo danach", "Sonntag davor"]);
    await removePlanEntries(db, [(await loadAll(db)).plan.find((e) => e._id === a._id) as PlanEntryDoc]);
    expect((await loadAll(db)).plan.map((e) => e.title)).toEqual(["Mo danach"]);
    expect(await clearPlanRange(db, "2030-01-01", "2030-01-07", (await loadAll(db)).plan)).toBe(0);
  });

  it("ein gelöschtes Rezept lässt den Eintrag mit gemerktem Namen stehen", async () => {
    const db = memDb();
    const r = await saveRecipe(db, mk("Wird gelöscht"), devA);
    await add(db, { date: "2026-12-14", slot: "mittag", recipeId: r._id, title: r.title });
    await deleteRecipe(db, (await loadAll(db)).recipes[0] as RecipeDoc);
    const all = await loadAll(db);
    expect(all.recipes).toHaveLength(0);
    expect(all.plan).toHaveLength(1);
    expect(all.plan[0]).toMatchObject({ recipeId: r._id, title: "Wird gelöscht" });
  });
});

describe("Essensplan: Sicherungsdatei", () => {
  it("steht in der Sicherung, wird beim Abgleich aber nur auf ausdrücklichen Wunsch ergänzt", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Brot"), devA);
    await add(a, { date: "2026-12-14", slot: "mittag", recipeId: r._id, title: r.title });
    await add(a, { date: "2026-12-14", slot: "abend", title: "Pizza vom Lieferdienst" });

    const file = await fileOf(a);
    expect(file.docs.filter((d) => String(d["_id"]).startsWith("plan:"))).toHaveLength(2);

    const plan = await analyzeFile(b, file);
    expect(plan.mealPlan.inFile).toBe(2);
    expect(plan.mealPlan.add).toHaveLength(2);
    expect(plan.ignored).toBe(0);

    // ohne Haken: Rezept kommt, der Plan nicht
    await applyPlan(b, plan, new Set(plan.units.map((u) => u.id)), devB);
    let bAll = await loadAll(b);
    expect(bAll.recipes).toHaveLength(1);
    expect(bAll.plan).toHaveLength(0);

    // mit Haken: fehlende Einträge werden ergänzt
    await applyPlan(b, plan, new Set(), devB, { includeMealPlan: true });
    bAll = await loadAll(b);
    expect(bAll.plan.map((e) => e.title).sort()).toEqual(["Brot", "Pizza vom Lieferdienst"]);
    expect(bAll.plan.find((e) => e.title === "Brot")?.recipeId).toBe(r._id);
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("überschreibt nie, was hier schon steht, und meldet nichts Neues bei gleichem Stand", async () => {
    const a = memDb();
    const b = memDb();
    const e = await add(a, { date: "2026-12-14", slot: "abend", title: "Suppe" });
    const first = await analyzeFile(b, await fileOf(a));
    await applyPlan(b, first, new Set(), devB, { includeMealPlan: true });

    // hier geändert, dort (a) anders geändert: beim Einlesen passiert mit dem Plan nichts
    await editPlanEntry(b, e._id, { note: "hier geändert" }, devB);
    await editPlanEntry(a, e._id, { note: "dort geändert" }, devA);
    const again = await analyzeFile(b, await fileOf(a));
    expect(again.mealPlan.add).toHaveLength(0);
    await applyPlan(b, again, new Set(), devB, { includeMealPlan: true });
    expect((await loadAll(b)).plan[0]?.note).toBe("hier geändert");
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("hier gelöschte Einträge kommen nur mit dem Haken wieder", async () => {
    const a = memDb();
    const b = memDb();
    await add(a, { date: "2026-12-14", slot: "abend", title: "Suppe" });
    const p1 = await analyzeFile(b, await fileOf(a));
    await applyPlan(b, p1, new Set(), devB, { includeMealPlan: true });
    await removePlanEntries(b, (await loadAll(b)).plan);
    expect((await loadAll(b)).plan).toHaveLength(0);

    const p2 = await analyzeFile(b, await fileOf(a));
    // gelöscht heißt hier: nicht wieder aufgedrängt
    expect(p2.mealPlan.add).toHaveLength(0);
  });

  it("eine Datei mit Plan lässt sich auch ohne Plan-Auswahl einlesen (nichts geht kaputt)", async () => {
    const a = memDb();
    const b = memDb();
    await add(a, { date: "2026-12-14", slot: "abend", title: "Suppe" });
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(0);
    const res = await applyPlan(b, plan, new Set(), devB);
    expect(res.failed).toEqual([]);
    expect((await loadAll(b)).plan).toHaveLength(0);
  });
});
