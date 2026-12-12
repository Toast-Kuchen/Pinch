import { describe, expect, it } from "vitest";
import { emptyRecipe, newItemId, type RecipeDoc } from "@rezept/shared";
import { autoResolveIdentical, findConflicts, keepAllCurrent, loadConflict, resolveConflict, takeAllOther } from "../src/db/conflicts.js";
import { loadAll, saveRecipe, toggleFavorite } from "../src/db/ops.js";
import { devA, devB, memDb } from "./helpers.js";

function mk(title: string): RecipeDoc {
  const r = emptyRecipe(devA.id);
  r.title = title;
  r.servings = 4;
  r.ingredients = [{ id: newItemId(), amount: 1, unit: null, name: "Zutat" }];
  return r;
}

describe("Abgleich zweier Datenbanken (PouchDB-Replikation, Grundlage für den Abgleich per Datei)", () => {
  it("überträgt Rezepte und Löschungen in beide Richtungen", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Von A"), devA);
    await a.sync(b);
    expect((await loadAll(b)).recipes.map((x) => x.title)).toEqual(["Von A"]);
    await saveRecipe(b, mk("Von B"), devB);
    await a.sync(b);
    expect((await loadAll(a)).recipes.map((x) => x.title).sort()).toEqual(["Von A", "Von B"]);
    // Löschvermerk wird übertragen
    await a.remove(r._id, (await a.get(r._id))._rev);
    await a.sync(b);
    expect((await loadAll(b)).recipes.map((x) => x.title)).toEqual(["Von B"]);
  });

  it("überträgt Bilder (Anhänge) vollständig", async () => {
    const a = memDb();
    const b = memDb();
    await a.put({ _id: "image:1", type: "image", schemaVersion: 1, mime: "image/jpeg", _attachments: { file: { content_type: "image/jpeg", data: Buffer.from("FOTO-BYTES") }, thumb: { content_type: "image/jpeg", data: Buffer.from("T") } } } as never);
    await a.sync(b);
    expect(Buffer.from((await b.getAttachment("image:1", "file")) as never).toString()).toBe("FOTO-BYTES");
  });

  it("hält die Änderungshistorie und kann sie mit new_edits:false in eine andere Datenbank schreiben", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Historie"), devA);
    await saveRecipe(a, { ...r, title: "Historie 2" }, devA);
    const doc = await a.get(r._id, { revs: true });
    expect(doc._revisions?.ids).toHaveLength(2);
    const { _revisions, ...plain } = doc;
    await b.bulkDocs([{ ...plain, _revisions } as never], { new_edits: false });
    expect((await b.get(r._id))._rev).toBe(doc._rev);
    expect((await b.get(r._id)).title).toBe("Historie 2");
  });
});

describe("Konfliktbehandlung", () => {
  /** Zwei Geräte starten mit demselben Rezept. */
  async function conflictSetup() {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Gulasch"), devA);
    await a.replicate.to(b);
    return { a, b, id: r._id };
  }

  it("gleichzeitige Änderung auf zwei Geräten wird erkannt und nichts geht verloren", async () => {
    const { a, b, id } = await conflictSetup();
    // beide ändern unterschiedliche Felder, ohne voneinander zu wissen
    await saveRecipe(a, { ...(await a.get(id)), servings: 8 } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), title: "Gulasch nach Omas Art" } as RecipeDoc, devB);
    await a.sync(b);

    for (const db of [a, b]) {
      const conflicts = await findConflicts(db);
      expect(conflicts, "Konflikt auf beiden Geräten sichtbar").toHaveLength(1);
      const d = await loadConflict(db, id);
      expect(d?.diffs.map((x) => x.field).sort()).toEqual(["servings", "title"]);
      // beide Versionen sind weiterhin abrufbar
      const titles = new Set([d?.current["title"], d?.other["title"]]);
      expect(titles.has("Gulasch nach Omas Art") && titles.has("Gulasch")).toBe(true);
    }
  });

  it("feldweise Auflösung wird beim nächsten Abgleich auf das andere Gerät übertragen", async () => {
    const { a, b, id } = await conflictSetup();
    await saveRecipe(a, { ...(await a.get(id)), servings: 8 } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), title: "Gulasch nach Omas Art" } as RecipeDoc, devB);
    await a.sync(b);

    const d = (await loadConflict(a, id))!;
    // Ziel: Titel von B, Portionen von A
    const choices = Object.fromEntries(d.diffs.map((x) => [x.field, (x.field === "title" ? (x.current === "Gulasch nach Omas Art" ? "current" : "other") : (x.current === 8 ? "current" : "other"))])) as never;
    await resolveConflict(a, d, choices, devA);
    expect(await findConflicts(a)).toHaveLength(0);
    await a.sync(b);
    for (const db of [a, b]) {
      const doc = await db.get(id, { conflicts: true });
      expect(doc.title).toBe("Gulasch nach Omas Art");
      expect(doc.servings).toBe(8);
      expect(doc._conflicts).toBeUndefined();
    }
  });

  it("'alles aktuelle' / 'alles andere' übernehmen", async () => {
    const { a, b, id } = await conflictSetup();
    await saveRecipe(a, { ...(await a.get(id)), notes: "A" } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), notes: "B" } as RecipeDoc, devB);
    await a.sync(b);
    const d = (await loadConflict(a, id))!;
    const winnerNotes = d.current["notes"];
    await resolveConflict(a, d, takeAllOther(d), devA);
    expect((await a.get(id)).notes).toBe(winnerNotes === "A" ? "B" : "A");
    expect(await findConflicts(a)).toHaveLength(0);
    const d2 = await loadConflict(a, id);
    expect(d2).toBeNull();
    void keepAllCurrent;
  });

  it("identische gleichzeitige Änderungen werden automatisch bereinigt (ohne Datenverlust)", async () => {
    const { a, b, id } = await conflictSetup();
    await toggleFavorite(a, id, devA);
    await toggleFavorite(b, id, devB);
    await a.sync(b);
    expect(await findConflicts(a)).toHaveLength(1);
    expect(await autoResolveIdentical(a)).toBe(1);
    expect(await findConflicts(a)).toHaveLength(0);
    expect((await a.get(id)).favorite).toBe(true);
    await a.sync(b);
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("unterschiedliche Änderungen werden NICHT automatisch überschrieben", async () => {
    const { a, b, id } = await conflictSetup();
    await saveRecipe(a, { ...(await a.get(id)), notes: "X" } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), notes: "Y" } as RecipeDoc, devB);
    await a.sync(b);
    expect(await autoResolveIdentical(a)).toBe(0);
    expect(await findConflicts(a)).toHaveLength(1);
  });
});
