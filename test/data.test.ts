import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyRecipe, newItemId, planAddToList, type RecipeDoc } from "@rezept/shared";
import {
  addCategory, addImage, addManualShopItem, addToShopping, ConflictError, deleteCategory, deleteRecipe, getImageBlob, loadAll,
  mergeShoppingDuplicates, newTranslation, removeImage, removeShopItems, renameCategory, saveRecipe, saveTranslation, toggleFavorite, toggleShopItem, updateDoc,
} from "../src/db/ops.js";
import { devA, memDb, startCouch, type TestCouch } from "./helpers.js";

let c: TestCouch;
beforeAll(async () => {
  c = await startCouch();
});
afterAll(async () => c.stop());

function recipe(title: string): RecipeDoc {
  const r = emptyRecipe(devA.id);
  r.title = title;
  r.ingredients = [
    { id: newItemId(), amount: 250, unit: "g", name: "Mehl" },
    { id: newItemId(), amount: 3, unit: null, name: "Eier" },
  ];
  r.steps = [{ id: newItemId(), text: "Backen." }];
  return r;
}

describe("Rezepte anlegen, bearbeiten, löschen", () => {
  it("speichert, lädt und bearbeitet", async () => {
    const db = memDb(c);
    const saved = await saveRecipe(db, recipe("Kuchen"), devA);
    expect(saved._rev).toMatch(/^1-/);
    const all = await loadAll(db);
    expect(all.recipes).toHaveLength(1);
    expect(all.recipes[0]).toMatchObject({ title: "Kuchen", updatedBy: "dev-aaaa", updatedByName: "iPhone", schemaVersion: 1 });
    const edited = await saveRecipe(db, { ...saved, title: "Käsekuchen", servings: 8 }, devA);
    expect(edited._rev).toMatch(/^2-/);
    expect((await db.get(saved._id)).title).toBe("Käsekuchen");
  });
  it("validiert Eingaben", async () => {
    const db = memDb(c);
    await expect(saveRecipe(db, recipe("  "), devA)).rejects.toThrow(/Titel/);
  });
  it("meldet Bearbeitungskonflikt statt still zu überschreiben", async () => {
    const db = memDb(c);
    const saved = await saveRecipe(db, recipe("A"), devA);
    await saveRecipe(db, { ...saved, title: "B" }, devA); // anderer Stand dazwischen
    await expect(saveRecipe(db, { ...saved, title: "C" }, devA)).rejects.toBeInstanceOf(ConflictError);
    expect((await db.get(saved._id)).title).toBe("B");
  });
  it("Favorit umschalten", async () => {
    const db = memDb(c);
    const r = await saveRecipe(db, recipe("F"), devA);
    expect((await toggleFavorite(db, r._id, devA)).favorite).toBe(true);
    expect((await toggleFavorite(db, r._id, devA)).favorite).toBe(false);
  });
  it("Löschen entfernt Übersetzungen und Bilder mit", async () => {
    const db = memDb(c);
    const r = await saveRecipe(db, recipe("Weg"), devA);
    const img = await addImage(db, r._id, { file: Buffer.from("jpegdaten") as unknown as Blob, thumb: Buffer.from("t") as unknown as Blob, width: 10, height: 10, mime: "image/jpeg" }, { kind: "upload" }, devA);
    const r2 = await saveRecipe(db, { ...r, imageIds: [img._id], coverImageId: img._id }, devA);
    await saveTranslation(db, newTranslation(r2, "de", devA), devA);
    expect((await loadAll(db)).translations).toHaveLength(1);
    await deleteRecipe(db, r2);
    const all = await loadAll(db);
    expect(all.recipes).toHaveLength(0);
    expect(all.translations).toHaveLength(0);
    expect(all.images.size).toBe(0);
  });
});

describe("Bilder", () => {
  it("speichert Original und Vorschau als Anhang samt Quellenangabe", async () => {
    const db = memDb(c);
    const img = await addImage(db, null, { file: Buffer.from("ORIGINAL") as unknown as Blob, thumb: Buffer.from("THUMB") as unknown as Blob, width: 800, height: 600, mime: "image/jpeg" },
      { kind: "search", provider: "wikimedia", pageUrl: "https://commons/x", author: "Eva", license: "CC BY-SA 4.0" }, devA);
    const doc = await db.get(img._id);
    expect(doc.source).toMatchObject({ provider: "wikimedia", author: "Eva", license: "CC BY-SA 4.0" });
    expect(Buffer.from((await getImageBlob(db, img._id, "file")) as never).toString()).toBe("ORIGINAL");
    expect(Buffer.from((await getImageBlob(db, img._id, "thumb")) as never).toString()).toBe("THUMB");
    await removeImage(db, img._id);
    expect(await getImageBlob(db, img._id, "file")).toBeNull();
    await removeImage(db, img._id); // zweimal löschen ist harmlos
  });
});

describe("Kategorien", () => {
  it("anlegen (ohne Doppelte), umbenennen, löschen löst Rezepte", async () => {
    const db = memDb(c);
    const k = await addCategory(db, "Kuchen", devA, []);
    expect((await addCategory(db, "kuchen", devA, [k])).name).toBe("Kuchen");
    expect((await loadAll(db)).categories).toHaveLength(1);
    await renameCategory(db, k._id, "Torten", devA);
    const r = await saveRecipe(db, { ...recipe("Sachertorte"), categoryIds: [k._id] }, devA);
    const all = await loadAll(db);
    expect(all.categories[0]?.name).toBe("Torten");
    await deleteCategory(db, k._id, all.recipes, devA);
    const after = await loadAll(db);
    expect(after.categories).toHaveLength(0);
    expect(after.recipes.find((x) => x._id === r._id)?.categoryIds).toEqual([]);
  });
});

describe("Einkaufsliste", () => {
  const ref = (id: string) => [{ id, title: id }];
  it("übernimmt Zutaten, führt zusammen, hakt ab, entfernt", async () => {
    const db = memDb(c);
    let s = (await loadAll(db)).shop;
    let r = await addToShopping(db, [
      { name: "Mehl", amount: 250, unit: "g", recipeRefs: ref("r1") },
      { name: "Eier", amount: 3, unit: null, recipeRefs: ref("r1") },
    ], s, devA);
    expect(r).toEqual({ updated: 0, created: 2 });
    s = (await loadAll(db)).shop;
    r = await addToShopping(db, [{ name: "Mehl", amount: 500, unit: "g", recipeRefs: ref("r2") }, { name: "Milch", amount: 1, unit: "l", recipeRefs: ref("r2") }], s, devA);
    expect(r).toEqual({ updated: 1, created: 1 });
    s = (await loadAll(db)).shop;
    const mehl = s.find((x) => x.name === "Mehl")!;
    expect(mehl).toMatchObject({ amount: 750, unit: "g" });
    expect(mehl.recipeRefs.map((x) => x.id)).toEqual(["r1", "r2"]);

    await toggleShopItem(db, mehl._id, devA);
    s = (await loadAll(db)).shop;
    expect(s.find((x) => x.name === "Mehl")?.checked).toBe(true);
    // abgehakte Einträge werden nicht erweitert -> neuer Eintrag
    await addToShopping(db, [{ name: "Mehl", amount: 100, unit: "g", recipeRefs: ref("r3") }], s, devA);
    s = (await loadAll(db)).shop;
    expect(s.filter((x) => x.name === "Mehl")).toHaveLength(2);

    await addManualShopItem(db, "Zahnpasta", null, null, s, devA);
    s = (await loadAll(db)).shop;
    expect(s.map((x) => x.name)).toContain("Zahnpasta");
    await removeShopItems(db, s.filter((x) => x.checked));
    expect((await loadAll(db)).shop.some((x) => x.checked)).toBe(false);
  });
  it("mergeShoppingDuplicates räumt doppelte Einträge auf (z. B. nach Sync zweier Geräte)", async () => {
    const db = memDb(c);
    const mk = (name: string, amount: number | null, unit: string | null) => ({ _id: `shop:${name}${amount}`, type: "shop", name, amount, unit, checked: false, recipeRefs: [], sortKey: 1, schemaVersion: 1, createdAt: "t", updatedAt: "t", updatedBy: "d" });
    await db.bulkDocs([mk("Butter", 100, "g"), mk("Butter", 50, "g"), mk("Salz", null, null)] as never);
    const removed = await mergeShoppingDuplicates(db, (await loadAll(db)).shop, devA);
    expect(removed).toBe(1);
    const s = (await loadAll(db)).shop;
    expect(s).toHaveLength(2);
    expect(s.find((x) => x.name === "Butter")?.amount).toBe(150);
  });
  it("planAddToList ist rein (verändert Eingaben nicht)", () => {
    const existing = Object.freeze([]);
    expect(() => planAddToList(existing as never, [{ name: "X", amount: 1, unit: null, recipeRefs: [] }])).not.toThrow();
  });
});

describe("updateDoc", () => {
  it("wiederholt bei 409 mit frischem Stand", async () => {
    const db = memDb(c);
    const r = await saveRecipe(db, recipe("U"), devA);
    let calls = 0;
    const out = await updateDoc<RecipeDoc>(db, r._id, devA, (d) => {
      if (calls++ === 0) void db.put({ ...d, title: "dazwischen" }); // erzwingt Konflikt beim ersten Versuch (asynchron)
      d.notes = "neu";
    });
    expect(out.notes).toBe("neu");
  });
});
