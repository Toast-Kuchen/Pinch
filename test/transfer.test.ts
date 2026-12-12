import { describe, expect, it } from "vitest";
import { emptyRecipe, newItemId, translationId, type RecipeDoc } from "@rezept/shared";
import { autoResolveIdentical, findConflicts, loadConflict, resolveConflict, takeAllOther } from "../src/db/conflicts.js";
import { addCategory, deleteRecipe, loadAll, saveRecipe, saveTranslation, newTranslation } from "../src/db/ops.js";
import { analyzeFile, applyPlan, buildExportFile, parseExportFile, type ExportFile, type ImportPlan } from "../src/db/transfer.js";
import type { DB } from "../src/db/types.js";
import { devA, devB, memDb } from "./helpers.js";

function mk(title: string, dev = devA): RecipeDoc {
  const r = emptyRecipe(dev.id);
  r.title = title;
  r.servings = 4;
  r.ingredients = [{ id: newItemId(), amount: 1, unit: null, name: "Zutat" }];
  return r;
}

async function addPhoto(db: DB, recipe: RecipeDoc, text = "FOTO"): Promise<string> {
  const id = `image:${Math.random().toString(16).slice(2)}`;
  await db.put({
    _id: id, type: "image", schemaVersion: 1, recipeId: recipe._id, mime: "image/jpeg", width: 10, height: 10, bytes: text.length, source: { kind: "upload" },
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", updatedBy: devA.id,
    _attachments: { file: { content_type: "image/jpeg", data: Buffer.from(text) }, thumb: { content_type: "image/jpeg", data: Buffer.from("T") } },
  } as never);
  const cur = await db.get(recipe._id);
  await db.put({ ...cur, imageIds: [...(cur["imageIds"] ?? []), id], coverImageId: cur["coverImageId"] ?? id } as never);
  return id;
}

/** Datei von `from` erzeugen, zum Text und wieder zurück (wie über das Dateisystem). */
async function fileOf(db: DB, dev = devA): Promise<ExportFile> {
  return parseExportFile(JSON.stringify(await buildExportFile(db, dev)));
}

async function importAll(db: DB, file: ExportFile, dev = devB): Promise<{ plan: ImportPlan; selected: Set<string> }> {
  const plan = await analyzeFile(db, file);
  const selected = new Set(plan.units.filter((u) => u.checked).map((u) => u.id));
  await applyPlan(db, plan, selected, dev);
  return { plan, selected };
}

async function lastSeq(db: DB): Promise<string | number> {
  return (await db.info()).update_seq;
}

describe("Export mit Verlauf", () => {
  it("enthält Revisionsketten, Anhänge und Löschvermerke", async () => {
    const a = memDb();
    const r = await saveRecipe(a, mk("Kuchen"), devA);
    await saveRecipe(a, { ...r, title: "Kuchen 2" }, devA);
    const gone = await saveRecipe(a, mk("Weg"), devA);
    await addPhoto(a, r);
    await deleteRecipe(a, (await a.get(gone._id)) as unknown as RecipeDoc);

    const f = await fileOf(a);
    expect(f.version).toBe(2);
    expect(f.deviceId).toBe(devA.id);
    const rec = f.docs.find((d) => d["_id"] === r._id);
    expect(rec?.["_revisions"].ids.length).toBeGreaterThanOrEqual(2);
    const tomb = f.docs.find((d) => d["_id"] === gone._id);
    expect(tomb?.["_deleted"]).toBe(true);
    const img = f.docs.find((d) => String(d["_id"]).startsWith("image:"));
    expect(typeof img?.["_attachments"]?.file?.data).toBe("string");
  });

  it("lehnt fremde und zu neue Dateien ab", () => {
    expect(() => parseExportFile("kein json")).toThrow(/JSON/);
    expect(() => parseExportFile(JSON.stringify({ format: "x", docs: [] }))).toThrow(/keine Sicherungsdatei/);
    expect(() => parseExportFile(JSON.stringify({ format: "rezeptverwaltung-export", version: 9, schemaVersion: 1, docs: [] }))).toThrow(/neueren App-Version/);
  });
});

describe("Abgleich per Datei", () => {
  it("neu: Rezept, Bild und Kategorie werden ergänzt, mit gleichem Verlauf wie auf dem anderen Gerät", async () => {
    const a = memDb();
    const b = memDb();
    const cat = await addCategory(a, "Kuchen", devA, []);
    const r = await saveRecipe(a, { ...mk("Käsekuchen"), categoryIds: [cat._id] }, devA);
    await addPhoto(a, r, "FOTO-BYTES");
    const file = await fileOf(a);

    const before = await lastSeq(b);
    const plan = await analyzeFile(b, file);
    expect(await lastSeq(b), "die Vorschau schreibt nichts").toEqual(before);
    expect(plan.units).toHaveLength(1);
    expect(plan.units[0]).toMatchObject({ action: "add", title: "Käsekuchen", checked: true, extras: ["1 Bild"] });
    expect(plan.categories.added).toEqual(["Kuchen"]);

    const res = await applyPlan(b, plan, new Set([r._id]), devB);
    expect(res).toMatchObject({ added: 1, failed: [] });
    expect((await b.get(r._id))._rev).toBe((await a.get(r._id))._rev);
    const all = await loadAll(b);
    expect(all.categories.map((c) => c.name)).toEqual(["Kuchen"]);
    expect(all.recipes[0]?.imageIds).toHaveLength(1);
    const imgId = all.recipes[0]?.imageIds[0] as string;
    expect(Buffer.from((await b.getAttachment(imgId, "file")) as never).toString()).toBe("FOTO-BYTES");

    // Danach ist alles gleich
    const again = await analyzeFile(b, file);
    expect(again.units).toHaveLength(0);
    expect(again.unchanged).toBe(1);
  });

  it("Datei setzt die lokale Fassung fort: aktualisieren, kein Konflikt", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Gulasch"), devA);
    await importAll(b, await fileOf(a));
    const r2 = await saveRecipe(a, { ...(await a.get(r._id)), title: "Gulasch nach Omas Art", servings: 8 } as RecipeDoc, devA);

    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(1);
    expect(plan.units[0]).toMatchObject({ action: "update", title: "Gulasch nach Omas Art" });
    expect(plan.units[0]?.changed.sort()).toEqual(["Portionen", "Titel"]);
    expect(plan.units[0]?.here?.by).toBe("iPhone");
    await applyPlan(b, plan, new Set([r._id]), devB);
    expect((await b.get(r._id))._rev).toBe(r2._rev);
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("lokale Fassung ist neuer: nichts zu tun", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Suppe"), devA);
    await importAll(b, await fileOf(a));
    await saveRecipe(b, { ...(await b.get(r._id)), notes: "mehr Salz" } as RecipeDoc, devB);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(0);
    expect(plan.unchanged).toBe(1);
  });

  it("beide unabhängig geändert: Konflikt mit sichtbaren Unterschieden, Auflösung kommt ohne neuen Konflikt zurück", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Pfannkuchen"), devA);
    await importAll(b, await fileOf(a));
    await saveRecipe(a, { ...(await a.get(r._id)), servings: 8 } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(r._id)), title: "Pfannkuchen fein" } as RecipeDoc, devB);

    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units[0]).toMatchObject({ action: "conflict", checked: true });
    expect(plan.units[0]?.changed.sort()).toEqual(["Portionen", "Titel"]);
    await applyPlan(b, plan, new Set([r._id]), devB);

    const conflicts = await findConflicts(b);
    expect(conflicts).toHaveLength(1);
    const d = (await loadConflict(b, r._id))!;
    expect(d.diffs.map((x) => x.field).sort()).toEqual(["servings", "title"]);
    // beide Fassungen sind erhalten
    expect(new Set([d.current["title"], d.other["title"]])).toEqual(new Set(["Pfannkuchen", "Pfannkuchen fein"]));
    expect(new Set([d.current["servings"], d.other["servings"]])).toEqual(new Set([4, 8]));

    // Entscheidung auf B, Datei zurück zu A
    await resolveConflict(b, d, takeAllOther(d), devB);
    expect(await findConflicts(b)).toHaveLength(0);
    const back = await analyzeFile(a, await fileOf(b, devB));
    expect(back.units[0]?.action, "Auflösung ist eine Fortsetzung, kein neuer Konflikt").toBe("update");
    await applyPlan(a, back, new Set([r._id]), devA);
    expect(await findConflicts(a)).toHaveLength(0);
    expect((await a.get(r._id))._rev).toBe((await b.get(r._id))._rev);
  });

  it("gleicher Inhalt mit anderem Verlauf wird ohne Rückfrage zusammengeführt", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Brot"), devA);
    await importAll(b, await fileOf(a));
    // beide setzen den Favoriten, jeder für sich
    await saveRecipe(a, { ...(await a.get(r._id)), favorite: true } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(r._id)), favorite: true } as RecipeDoc, devB);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units, "keine Rückfrage nötig").toHaveLength(0);
    await applyPlan(b, plan, new Set(), devB);
    await autoResolveIdentical(b);
    expect(await findConflicts(b)).toHaveLength(0);
    expect((await b.get(r._id))["favorite"]).toBe(true);
  });

  it("in der Datei gelöscht: wird nur nach Nachfrage gelöscht, mit Bild und Übersetzung", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Eintopf"), devA);
    await addPhoto(a, r);
    await saveTranslation(a, newTranslation((await a.get(r._id)) as unknown as RecipeDoc, "en", devA), devA);
    await importAll(b, await fileOf(a));
    expect((await loadAll(b)).translations).toHaveLength(1);
    await deleteRecipe(a, (await a.get(r._id)) as unknown as RecipeDoc);

    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(1);
    expect(plan.units[0]).toMatchObject({ action: "delete", title: "Eintopf", checked: false });

    // nicht angehakt: bleibt
    await applyPlan(b, plan, new Set(), devB);
    expect((await loadAll(b)).recipes).toHaveLength(1);
    // angehakt: weg, samt Bild und Übersetzung
    const res = await applyPlan(b, plan, new Set([r._id]), devB);
    expect(res.deleted).toBe(1);
    const all = await loadAll(b);
    expect(all.recipes).toHaveLength(0);
    expect(all.translations).toHaveLength(0);
    expect(all.images.size).toBe(0);
  });

  it("in der Datei gelöscht, hier später geändert: bleibt erhalten", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Salat"), devA);
    await importAll(b, await fileOf(a));
    await deleteRecipe(a, (await a.get(r._id)) as unknown as RecipeDoc);
    await saveRecipe(b, { ...(await b.get(r._id)), notes: "wichtig" } as RecipeDoc, devB);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(0);
    expect(plan.keptEdited).toEqual(["Salat"]);
  });

  it("hier gelöscht, in der Datei danach geändert: Wiederherstellen anbieten", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Kompott"), devA);
    await importAll(b, await fileOf(a));
    await deleteRecipe(b, (await b.get(r._id)) as unknown as RecipeDoc);
    await saveRecipe(a, { ...(await a.get(r._id)), notes: "mit Zimt" } as RecipeDoc, devA);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units[0]).toMatchObject({ action: "restore", title: "Kompott", checked: true });
    await applyPlan(b, plan, new Set([r._id]), devB);
    expect((await loadAll(b)).recipes.map((x) => x.notes)).toEqual(["mit Zimt"]);
  });

  it("hier gelöscht, Datei kennt nur die alte Fassung: bleibt gelöscht", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Kompott"), devA);
    await importAll(b, await fileOf(a));
    await deleteRecipe(b, (await b.get(r._id)) as unknown as RecipeDoc);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(0);
    expect((await loadAll(b)).recipes).toHaveLength(0);
  });

  it("neue Übersetzung zu einem sonst gleichen Rezept wird angeboten", async () => {
    const a = memDb();
    const b = memDb();
    const r = await saveRecipe(a, mk("Pizza"), devA);
    await importAll(b, await fileOf(a));
    await saveTranslation(a, newTranslation((await a.get(r._id)) as unknown as RecipeDoc, "it", devA), devA);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(1);
    expect(plan.units[0]).toMatchObject({ action: "extra", title: "Pizza", extras: ["Übersetzung IT"] });
    await applyPlan(b, plan, new Set([r._id]), devB);
    expect((await b.get(translationId(r._id, "it")))["lang"]).toBe("it");
  });

  it("Kategorien mit gleichem Namen werden auf beiden Geräten zur selben zusammengeführt", async () => {
    const a = memDb();
    const b = memDb();
    const mkCat = (id: string) => ({ _id: id, type: "category", name: "Desserts", sortOrder: 0, schemaVersion: 1, createdAt: "2026-01-01", updatedAt: "2026-01-01", updatedBy: "x" });
    await a.put(mkCat("category:aaa") as never);
    await b.put(mkCat("category:bbb") as never);
    const ra = await saveRecipe(a, { ...mk("Tiramisu"), categoryIds: ["category:aaa"] }, devA);
    const rb = await saveRecipe(b, { ...mk("Panna Cotta", devB), categoryIds: ["category:bbb"] }, devB);

    // B liest A: die kleinere ID (aaa) gilt, Rezepte von B zeigen danach darauf
    const planB = await analyzeFile(b, await fileOf(a));
    expect(planB.categories.merged).toEqual(["Desserts"]);
    await applyPlan(b, planB, new Set([ra._id]), devB);
    let allB = await loadAll(b);
    expect(allB.categories.map((c) => c._id)).toEqual(["category:aaa"]);
    expect(allB.recipes.map((x) => x.categoryIds.join()).sort()).toEqual(["category:aaa", "category:aaa"]);

    // A liest B: nichts Neues bei den Kategorien, das Rezept von B kommt mit der gemeinsamen Kategorie an
    const planA = await analyzeFile(a, await fileOf(b, devB));
    expect(planA.categories.merged).toEqual([]);
    expect(planA.units.map((u) => u.id)).toEqual([rb._id]);
    await applyPlan(a, planA, new Set([rb._id]), devA);
    const allA = await loadAll(a);
    expect(allA.categories.map((c) => c._id)).toEqual(["category:aaa"]);
    expect(allA.recipes).toHaveLength(2);
    expect(allA.recipes.every((x) => x.categoryIds.join() === "category:aaa")).toBe(true);
    expect(await findConflicts(a)).toHaveLength(0);
    allB = await loadAll(b);
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("die Einkaufsliste wird nicht abgeglichen, außer man verlangt es ausdrücklich", async () => {
    const a = memDb();
    const b = memDb();
    await a.put({ _id: "shop:1", type: "shop", name: "Mehl", amount: 500, unit: "g", checked: false, recipeRefs: [], sortKey: 1, schemaVersion: 1, createdAt: "x", updatedAt: "x", updatedBy: "x" } as never);
    await saveRecipe(a, mk("Brot"), devA);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.shop.inFile).toBe(1);
    await applyPlan(b, plan, new Set(plan.units.map((u) => u.id)), devB);
    expect((await loadAll(b)).shop).toHaveLength(0);
    await applyPlan(b, plan, new Set(), devB, { includeShop: true });
    expect((await loadAll(b)).shop.map((s) => s.name)).toEqual(["Mehl"]);
  });

  it("nicht angehakte Einheiten werden nicht übernommen", async () => {
    const a = memDb();
    const b = memDb();
    await saveRecipe(a, mk("Eins"), devA);
    const two = await saveRecipe(a, mk("Zwei"), devA);
    const plan = await analyzeFile(b, await fileOf(a));
    expect(plan.units).toHaveLength(2);
    await applyPlan(b, plan, new Set([two._id]), devB);
    expect((await loadAll(b)).recipes.map((r) => r.title)).toEqual(["Zwei"]);
  });

  it("alte Sicherung (ohne Verlauf): ergänzt nur, was hier fehlt, und überschreibt nichts", async () => {
    const b = memDb();
    const have = await saveRecipe(b, mk("Vorhanden"), devB);
    const old: ExportFile = {
      format: "rezeptverwaltung-export", version: 1, appVersion: "1.0.0", schemaVersion: 1, exportedAt: "2026-12-01T10:00:00.000Z", device: "Altgerät",
      docs: [
        { ...(await b.get(have._id)), _rev: undefined, title: "Aus alter Datei, anders" },
        { ...mk("Neu aus alter Datei"), _rev: undefined },
      ],
    };
    const parsed = parseExportFile(JSON.stringify(old));
    const plan = await analyzeFile(b, parsed);
    expect(plan.legacy).toBe(true);
    expect(plan.units.map((u) => `${u.action}:${u.title}`)).toEqual(["add:Neu aus alter Datei"]);
    await applyPlan(b, plan, new Set(plan.units.map((u) => u.id)), devB);
    const titles = (await loadAll(b)).recipes.map((r) => r.title).sort();
    expect(titles).toEqual(["Neu aus alter Datei", "Vorhanden"]);
  });

  it("drei Geräte: Änderungen wandern über zwei Dateien ohne Konflikt weiter", async () => {
    const a = memDb();
    const b = memDb();
    const c = memDb();
    const r = await saveRecipe(a, mk("Wanderrezept"), devA);
    await importAll(b, await fileOf(a));
    await saveRecipe(b, { ...(await b.get(r._id)), notes: "von B" } as RecipeDoc, devB);
    await importAll(c, await fileOf(b, devB));
    await saveRecipe(c, { ...(await c.get(r._id)), servings: 6 } as RecipeDoc, { id: "dev-cccc", name: "iPad" });
    await importAll(a, await fileOf(c, { id: "dev-cccc", name: "iPad" }), devA);
    const doc = await a.get(r._id, { conflicts: true });
    expect(doc["notes"]).toBe("von B");
    expect(doc["servings"]).toBe(6);
    expect(doc._conflicts).toBeUndefined();
  });
});
