/**
 * Zentraler App-Speicher: hält alle Daten des Geräts im Arbeitsspeicher (schnelle Suche, offline)
 * und beobachtet die lokale Datenbank. Es gibt keinen Server; Daten verlassen das Gerät nur als Datei.
 */
import { useSyncExternalStore } from "react";
import {
  buildIndex, type CategoryDoc, type ImageDoc, type IndexEntry, type PlanEntryDoc, type RecipeDoc, type ShopItemDoc, type TranslationDoc,
} from "@rezept/shared";
import { autoResolveIdentical, findConflicts } from "./conflicts.js";
import { getDevice, openLocalDb, setDeviceName, type DeviceInfo } from "./local.js";
import { loadAll } from "./ops.js";
import type { ConflictInfo, DB } from "./types.js";
import { clearAutoRetry, warmUpIndexedDb } from "../lib/startup.js";

export interface Prefs {
  welcomeSeen: boolean;
  /** Freiwillige E-Mail-Adresse für den Übersetzungsdienst (höheres Tageslimit); bleibt auf dem Gerät, wird nicht exportiert */
  translateEmail: string;
  /** Eigene Zuordnung von Zutaten zu Kategorien der Einkaufsliste (Schlüssel aus `aisleKey`); gilt nur auf diesem Gerät, nicht in der Sicherungsdatei */
  aisleMemory: Record<string, string>;
}

export interface StorageInfo {
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export interface AppState {
  ready: boolean;
  /** Aktueller Startschritt (für die Anzeige, falls der Start hängt) */
  startStep: string;
  error: string | null;
  device: DeviceInfo;
  recipes: RecipeDoc[];
  categories: CategoryDoc[];
  translations: TranslationDoc[];
  shop: ShopItemDoc[];
  /** Essensplan (pro Telefon, wird nicht abgeglichen) */
  plan: PlanEntryDoc[];
  images: Map<string, ImageDoc>;
  index: IndexEntry[];
  conflicts: ConflictInfo[];
  storage: StorageInfo;
  prefs: Prefs;
  /** Neue App-Version steht bereit */
  updateReady: boolean;
}

const initial: AppState = {
  ready: false,
  startStep: "",
  error: null,
  device: { id: "", name: "" },
  recipes: [],
  categories: [],
  translations: [],
  shop: [],
  plan: [],
  images: new Map(),
  index: [],
  conflicts: [],
  storage: { persisted: null, usage: null, quota: null },
  prefs: { welcomeSeen: false, translateEmail: "", aisleMemory: {} },
  updateReady: false,
};

let state: AppState = initial;
const listeners = new Set<() => void>();

function set(p: Partial<AppState>): void {
  state = { ...state, ...p };
  for (const l of [...listeners]) l();
}

export const getState = (): AppState => state;
export const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useApp = (): AppState => useSyncExternalStore(subscribe, getState, getState);

// ---------------------------------------------------------------------------

let local: DB | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let cleanup: (() => void)[] = [];

export function getLocal(): DB {
  if (!local) throw new Error("Datenbank ist noch nicht geöffnet.");
  return local;
}
export const getDeviceInfo = (): DeviceInfo => state.device;

export interface InitOptions {
  /** In Tests: eine vorhandene Datenbank statt der Browser-Datenbank verwenden */
  local?: DB;
}

export async function init(opts: InitOptions = {}): Promise<void> {
  try {
    if (!opts.local) {
      set({ startStep: "Speicher aufwecken" });
      await warmUpIndexedDb();
    }
    set({ startStep: "Datenbank öffnen" });
    local = opts.local ?? openLocalDb();
    await local.info();
    set({ startStep: "Geräte-Kennung lesen" });
    const device = await getDevice(local);
    set({ startStep: "Einstellungen lesen" });
    const prefs = await readPrefs();
    set({ device, prefs, startStep: "Rezepte laden" });
    await refresh();

    const ch = local.changes({ since: "now", live: true }).on("change", scheduleRefresh);
    cleanup.push(() => ch.cancel());

    clearAutoRetry();
    set({ ready: true, startStep: "" });
    void refreshStorage(true);
  } catch (e) {
    const step = state.startStep;
    set({
      error: `Die lokale Datenbank konnte nicht geöffnet werden${step ? ` (Schritt „${step}“)` : ""}: ${(e as Error).message}`,
      ready: true,
    });
  }
}

export async function shutdown(): Promise<void> {
  cleanup.forEach((f) => f());
  cleanup = [];
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
}

export function resetStoreForTests(): void {
  state = { ...initial, images: new Map() };
}

// ---- Laden / Aktualisieren ----

export function scheduleRefresh(): void {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refresh();
  }, 120);
}

export function refresh(): Promise<void> {
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  refreshing = (async () => {
    try {
      do {
        refreshAgain = false;
        const db = getLocal();
        const all = await loadAll(db);
        let conflicts = await findConflicts(db);
        if (conflicts.length > 0) {
          // Nur wirklich identische Versionen werden automatisch bereinigt – alles andere bleibt sichtbar.
          const n = await autoResolveIdentical(db);
          if (n > 0) conflicts = await findConflicts(db);
        }
        set({
          recipes: all.recipes,
          categories: all.categories,
          translations: all.translations,
          shop: all.shop,
          plan: all.plan,
          images: all.images,
          index: buildIndex(all.recipes, all.categories, all.translations),
          conflicts,
        });
      } while (refreshAgain);
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

// ---- Einstellungen (nur lokal, werden nicht exportiert) ----

/** Liest die gemerkte Zuordnung aus den lokalen Einstellungen; Unbrauchbares wird übergangen. */
function readAisleMemory(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string" && k) out[k] = v;
    }
  }
  return out;
}

async function readPrefs(): Promise<Prefs> {
  try {
    const d = await getLocal().get("_local/prefs");
    return {
      welcomeSeen: !!d["welcomeSeen"],
      translateEmail: typeof d["translateEmail"] === "string" ? d["translateEmail"] : "",
      aisleMemory: readAisleMemory(d["aisleMemory"]),
    };
  } catch {
    return { welcomeSeen: false, translateEmail: "", aisleMemory: {} };
  }
}

export async function setPrefs(p: Partial<Prefs>): Promise<void> {
  const next = { ...state.prefs, ...p };
  const db = getLocal();
  let rev: string | undefined;
  try {
    rev = (await db.get("_local/prefs"))._rev;
  } catch {
    /* neu */
  }
  await db.put({ _id: "_local/prefs", ...(rev ? { _rev: rev } : {}), ...next });
  set({ prefs: next });
}

// ---- Entwurf des Rezept-Editors (überlebt App-Neustarts auf iOS; wird nicht exportiert) ----

export interface EditorDraft {
  recipeId: string;
  savedAt: string;
  recipe: RecipeDoc;
}

export async function saveEditorDraft(d: EditorDraft): Promise<void> {
  const db = getLocal();
  let rev: string | undefined;
  try {
    rev = (await db.get("_local/editor-draft"))._rev;
  } catch {
    /* neu */
  }
  await db.put({ _id: "_local/editor-draft", ...(rev ? { _rev: rev } : {}), ...d });
}

export async function loadEditorDraft(recipeId: string): Promise<EditorDraft | null> {
  try {
    const d = (await getLocal().get("_local/editor-draft")) as unknown as EditorDraft;
    return d.recipeId === recipeId ? d : null;
  } catch {
    return null;
  }
}

export async function clearEditorDraft(): Promise<void> {
  try {
    const d = await getLocal().get("_local/editor-draft");
    await getLocal().remove(d);
  } catch {
    /* nichts zu löschen */
  }
}

// ---- Gerät ----

export async function renameDevice(name: string): Promise<void> {
  set({ device: await setDeviceName(getLocal(), name) });
}

// ---- Speicher ----

export async function refreshStorage(requestPersist = false): Promise<void> {
  const s = navigator.storage;
  if (!s) return;
  let persisted: boolean | null = null;
  try {
    if (requestPersist && s.persist) persisted = await s.persist();
    else if (s.persisted) persisted = await s.persisted();
  } catch {
    /* nicht unterstützt */
  }
  let usage: number | null = null;
  let quota: number | null = null;
  try {
    const e = await s.estimate?.();
    usage = e?.usage ?? null;
    quota = e?.quota ?? null;
  } catch {
    /* nicht unterstützt */
  }
  set({ storage: { persisted: persisted ?? state.storage.persisted, usage, quota } });
}

export function setUpdateReady(v: boolean): void {
  set({ updateReady: v });
}

/** Löscht ALLE Daten auf diesem Gerät unwiderruflich (nur eine Sicherungsdatei holt sie zurück). */
export async function deleteAllData(): Promise<void> {
  const db = getLocal();
  await db.destroy();
  local = null;
}

// ---- Abgeleitete Hilfen ----

export function categoryName(id: string): string {
  return state.categories.find((c) => c._id === id)?.name ?? "";
}

export function recipeById(id: string): RecipeDoc | undefined {
  return state.recipes.find((r) => r._id === id);
}

export function translationsFor(recipeId: string): TranslationDoc[] {
  return state.translations.filter((t) => t.recipeId === recipeId);
}
