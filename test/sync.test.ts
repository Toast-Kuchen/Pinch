import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyRecipe, newItemId, type RecipeDoc } from "@rezept/shared";
import { autoResolveIdentical, findConflicts, keepAllCurrent, loadConflict, resolveConflict, takeAllOther } from "../src/db/conflicts.js";
import { loadAll, saveRecipe, toggleFavorite } from "../src/db/ops.js";
import { SyncManager } from "../src/db/sync.js";
import type { SyncStatus } from "../src/db/types.js";
import { devA, devB, memDb, remoteDb, startCouch, waitFor, type TestCouch } from "./helpers.js";

let c: TestCouch;
beforeAll(async () => {
  c = await startCouch();
});
afterAll(async () => c.stop());

function mk(title: string): RecipeDoc {
  const r = emptyRecipe(devA.id);
  r.title = title;
  r.servings = 4;
  r.ingredients = [{ id: newItemId(), amount: 1, unit: null, name: "Zutat" }];
  return r;
}

async function oneShot(local: any, remote: any) {
  return local.sync(remote);
}

describe("Synchronisation zweier Geräte über den Server", () => {
  it("überträgt Rezepte in beide Richtungen", async () => {
    const remote = remoteDb(c, "sync1");
    const a = memDb(c);
    const b = memDb(c);
    const r = await saveRecipe(a, mk("Von A"), devA);
    await oneShot(a, remote);
    await oneShot(b, remote);
    expect((await loadAll(b)).recipes.map((x) => x.title)).toEqual(["Von A"]);
    await saveRecipe(b, mk("Von B"), devB);
    await oneShot(b, remote);
    await oneShot(a, remote);
    expect((await loadAll(a)).recipes.map((x) => x.title).sort()).toEqual(["Von A", "Von B"]);
    // Löschung wird übertragen
    await a.remove(r._id, (await a.get(r._id))._rev);
    await oneShot(a, remote);
    await oneShot(b, remote);
    expect((await loadAll(b)).recipes.map((x) => x.title)).toEqual(["Von B"]);
  });

  it("überträgt Bilder (Anhänge) vollständig", async () => {
    const remote = remoteDb(c, "sync2");
    const a = memDb(c);
    const b = memDb(c);
    await a.put({ _id: "image:1", type: "image", schemaVersion: 1, mime: "image/jpeg", _attachments: { file: { content_type: "image/jpeg", data: Buffer.from("FOTO-BYTES") }, thumb: { content_type: "image/jpeg", data: Buffer.from("T") } } } as never);
    await oneShot(a, remote);
    await oneShot(b, remote);
    expect(Buffer.from((await b.getAttachment("image:1", "file")) as never).toString()).toBe("FOTO-BYTES");
  });
});

describe("Konfliktbehandlung", () => {
  async function conflictSetup(name: string) {
    const remote = remoteDb(c, name);
    const a = memDb(c);
    const b = memDb(c);
    const r = await saveRecipe(a, mk("Gulasch"), devA);
    await oneShot(a, remote);
    await oneShot(b, remote);
    return { remote, a, b, id: r._id };
  }

  it("gleichzeitige Änderung auf zwei Geräten wird erkannt und nichts geht verloren", async () => {
    const { remote, a, b, id } = await conflictSetup("conf1");
    // beide offline ändern unterschiedliche Felder
    await saveRecipe(a, { ...(await a.get(id)), servings: 8 } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), title: "Gulasch nach Omas Art" } as RecipeDoc, devB);
    await oneShot(a, remote);
    await oneShot(b, remote);
    await oneShot(a, remote);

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

  it("feldweise Auflösung wird auf alle Geräte übertragen", async () => {
    const { remote, a, b, id } = await conflictSetup("conf2");
    await saveRecipe(a, { ...(await a.get(id)), servings: 8 } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), title: "Gulasch nach Omas Art" } as RecipeDoc, devB);
    await oneShot(a, remote);
    await oneShot(b, remote);
    await oneShot(a, remote);

    const d = (await loadConflict(a, id))!;
    // Ziel: Titel von B, Portionen von A
    const choices = Object.fromEntries(d.diffs.map((x) => [x.field, (x.field === "title" ? (x.current === "Gulasch nach Omas Art" ? "current" : "other") : (x.current === 8 ? "current" : "other"))])) as never;
    await resolveConflict(a, d, choices, devA);
    expect(await findConflicts(a)).toHaveLength(0);
    await oneShot(a, remote);
    await oneShot(b, remote);
    for (const db of [a, b]) {
      const doc = await db.get(id, { conflicts: true });
      expect(doc.title).toBe("Gulasch nach Omas Art");
      expect(doc.servings).toBe(8);
      expect(doc._conflicts).toBeUndefined();
    }
  });

  it("'alles aktuelle' / 'alles andere' übernehmen", async () => {
    const { remote, a, b, id } = await conflictSetup("conf3");
    await saveRecipe(a, { ...(await a.get(id)), notes: "A" } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), notes: "B" } as RecipeDoc, devB);
    await oneShot(a, remote);
    await oneShot(b, remote);
    await oneShot(a, remote);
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
    const { remote, a, b, id } = await conflictSetup("conf4");
    await toggleFavorite(a, id, devA);
    await toggleFavorite(b, id, devB);
    await oneShot(a, remote);
    await oneShot(b, remote);
    await oneShot(a, remote);
    expect(await findConflicts(a)).toHaveLength(1);
    expect(await autoResolveIdentical(a)).toBe(1);
    expect(await findConflicts(a)).toHaveLength(0);
    expect((await a.get(id)).favorite).toBe(true);
    await oneShot(a, remote);
    await oneShot(b, remote);
    expect(await findConflicts(b)).toHaveLength(0);
  });

  it("unterschiedliche Änderungen werden NICHT automatisch überschrieben", async () => {
    const { remote, a, b, id } = await conflictSetup("conf5");
    await saveRecipe(a, { ...(await a.get(id)), notes: "X" } as RecipeDoc, devA);
    await saveRecipe(b, { ...(await b.get(id)), notes: "Y" } as RecipeDoc, devB);
    await oneShot(a, remote);
    await oneShot(b, remote);
    await oneShot(a, remote);
    expect(await autoResolveIdentical(a)).toBe(0);
    expect(await findConflicts(a)).toHaveLength(1);
  });
});

describe("SyncManager (Live-Synchronisation, iOS-tauglich)", () => {
  it("meldet 'auth', wenn nicht angemeldet; startet nach Anmeldung", async () => {
    const remote = remoteDb(c, "mgr1");
    const local = memDb(c);
    let authed: boolean | "offline" = false;
    const states: string[] = [];
    const m = new SyncManager({ local, remote, checkAuth: async () => authed, onStatus: (s: SyncStatus) => states.push(s.state) });
    await m.start();
    expect(m.getStatus().state).toBe("auth");
    authed = "offline";
    await m.start();
    expect(m.getStatus().state).toBe("offline");
    authed = true;
    await saveRecipe(local, mk("Live"), devA);
    await m.start();
    await waitFor(async () => m.getStatus().state === "synced");
    expect(m.getStatus().lastSyncAt).toBeTruthy();
    expect((await remote.allDocs()).rows.map((r) => r.id).some((id) => id.startsWith("recipe:"))).toBe(true);
    // weitere Änderung wird live übertragen
    await saveRecipe(local, mk("Live 2"), devA);
    await waitFor(async () => (await remote.allDocs()).rows.length === 2);
    m.stop();
    expect(m.getStatus().state).toBe("paused");
  });

  it("syncOnce liefert Zusammenfassung", async () => {
    const remote = remoteDb(c, "mgr2");
    const other = memDb(c);
    await saveRecipe(other, mk("Vom Server"), devB);
    await other.sync(remote);
    const local = memDb(c);
    await saveRecipe(local, mk("Lokal"), devA);
    const m = new SyncManager({ local, remote, checkAuth: async () => true, onStatus: () => {} });
    const r = await m.syncOnce();
    expect(r).toEqual({ pulled: 1, pushed: 1 });
    m.stop();
    await expect(new SyncManager({ local, remote, checkAuth: async () => "offline", onStatus: () => {} }).syncOnce()).rejects.toThrow(/nicht erreichbar/);
  });
});
