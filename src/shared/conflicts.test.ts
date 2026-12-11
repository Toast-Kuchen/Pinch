import { describe, expect, it } from "vitest";
import { buildResolved, contentEqual, diffFields } from "./conflicts.js";
import { migrateDoc, needsMigration, validateRecipe } from "./migrate.js";
import { emptyRecipe, SCHEMA_VERSION } from "./model.js";
import { idType, newRecipeId, translationId, uuid } from "./ids.js";

const a = { _id: "r", _rev: "2-a", title: "Kuchen", servings: 4, updatedAt: "1", updatedBy: "x", ingredients: [{ name: "Mehl" }] };
const b = { _id: "r", _rev: "2-b", title: "Kuchen", servings: 6, updatedAt: "2", updatedBy: "y", ingredients: [{ name: "Mehl" }] };

describe("Konflikte", () => {
  it("ignoriert Metafelder beim Vergleich", () => {
    expect(contentEqual(a, { ...a, _rev: "9", updatedAt: "7", updatedBy: "q" })).toBe(true);
    expect(contentEqual(a, b)).toBe(false);
  });
  it("liefert Felddifferenzen", () => {
    expect(diffFields(a, b)).toEqual([{ field: "servings", current: 4, other: 6 }]);
  });
  it("baut aufgelöste Version feldweise", () => {
    const r = buildResolved(a, { ...b, title: "Torte" }, { servings: "other", title: "current" });
    expect(r["servings"]).toBe(6);
    expect(r["title"]).toBe("Kuchen");
    expect(r["_rev"]).toBe("2-a");
  });
  it("entfernt Felder, die in der anderen Version fehlen", () => {
    const r = buildResolved({ x: 1, y: 2 }, { x: 1 }, { y: "other" });
    expect("y" in r).toBe(false);
  });
});

describe("Migration und Validierung", () => {
  it("migriert Dokumente ohne schemaVersion", () => {
    const old = { _id: newRecipeId(), type: "recipe", title: "Alt" };
    expect(needsMigration(old)).toBe(true);
    const m = migrateDoc(old) as Record<string, unknown>;
    expect(m["schemaVersion"]).toBe(SCHEMA_VERSION);
    expect(m["ingredients"]).toEqual([]);
    expect(old).not.toHaveProperty("schemaVersion");
  });
  it("lässt neuere Versionen unangetastet", () => {
    const future = { _id: "recipe:x", schemaVersion: 99, foo: 1 };
    expect(migrateDoc(future)).toBe(future);
  });
  it("validiert Rezepte", () => {
    const r = emptyRecipe("d");
    expect(validateRecipe(r)).toContain("Der Titel fehlt.");
    r.title = "X";
    r.ingredients = [{ id: "1", amount: -1, unit: null, name: "" }];
    expect(validateRecipe(r).length).toBe(2);
    r.ingredients = [];
    expect(validateRecipe(r)).toEqual([]);
  });
});

describe("IDs", () => {
  it("Präfixe und Übersetzungs-ID", () => {
    const id = newRecipeId();
    expect(idType(id)).toBe("recipe");
    expect(translationId(id, "DE")).toBe(`translation:${id.slice(7)}:de`);
    expect(idType(translationId(id, "de"))).toBe("translation");
    expect(uuid()).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(Array.from({ length: 50 }, uuid)).size).toBe(50);
  });
});
