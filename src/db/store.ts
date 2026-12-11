/**
 * Zentraler App-Speicher: hält die lokale Kopie aller Daten im Arbeitsspeicher (schnelle Suche, offline),
 * beobachtet die lokale Datenbank und steuert die Synchronisation.
 */
import { useSyncExternalStore } from "react";
import {
  buildIndex, type CategoryDoc, type ImageDoc, type IndexEntry, type RecipeDoc, type ShopItemDoc, type TranslationDoc,
} from "@rezept/shared";
import { autoResolveIdentical, findConflicts } from "./conflicts.js";
import { getDevice, openLocalDb, openRemoteDb, setDeviceName, type DeviceInfo } from "./local.js";
import { loadAll } from "./ops.js";
import { SyncManager, checkSession, login as doLogin, logout as doLogout } from "./sync.js";
import type { ConflictInfo, DB, SyncStatus } from "./types.js";

export interface Prefs {
  welcomeSeen: boolean;
}

export interface StorageInfo {
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export interface AppState {
  ready: boolean;
  error: string | null;
  device: DeviceInfo;
  recipes: RecipeDoc[];
  categories: CategoryDoc[];
  translations: TranslationDoc[];
  shop: ShopItemDoc[];
  images: Map<string, ImageDoc>;
  index: IndexEntry[];
  conflicts: ConflictInfo[];
  sync: SyncStatus;
  /** true = angemeldet, false = nicht angemeldet, "offline" = Server nicht erreichbar, null = noch unbekannt */
  session: boolean | "offline" | null;
  online: boolean;
  storage: StorageInfo;
  prefs: Prefs;
  /** Neue App-Version steht bereit */
  updateReady: boolean;
}

const initial: AppState = {
  ready: false,
  error: null,
  device: { id: "", name: "" },
  recipes: [],
  categories: [],
  translations: [],
  shop: [],
  images: new Map(),
  index: [],
  conflicts: [],
  sync: { state: "idle", lastSyncAt: null, message: "Noch nicht synchronisiert", pending: 0 },
  session: null,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  storage: { persisted: null, usage: null, quota: null },
  prefs: { welcomeSeen: false },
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
let remote: DB | null = null;
let sync: SyncManager | null = null;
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
  local?: DB;
  remote?: DB;
  origin?: string;
  /** In Tests: keine Browser-Ereignisse (visibilitychange …) registrieren */
  noBrowserEvents?: boolean;
  checkAuth?: () => Promise<boolean | "offline">;
}

export async function init(opts: InitOptions = {}): Promise<void> {
  try {
    local = opts.local ?? openLocalDb();
    const device = await getDevice(local);
    remote = opts.remote ?? openRemoteDb(opts.origin);
    const origin = opts.origin ?? "";
    const check = opts.checkAuth ?? (() => checkSession(origin));
    sync = new SyncManager({
      local,
      remote,
      checkAuth: async () => {
        const r = await check();
        set({ session: r });
        return r;
      },
      onStatus: (s) => set({ sync: s }),
      onChange: scheduleRefresh,
    });
    const prefs = await readPrefs();
    set({ device, prefs });
    await refresh();

    const ch = local.changes({ since: "now", live: true }).on("change", scheduleRefresh);
    cleanup.push(() => ch.cancel());

    if (!opts.noBrowserEvents) {
      const onVis = () => {
        if (document.visibilityState === "visible") void startSync();
        else sync?.stop("Pausiert (App im Hintergrund)");
      };
      const onOnline = () => {
        set({ online: true });
        void startSync();
      };
      const onOffline = () => {
        set({ online: false });
        sync?.stop("Offline");
      };
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      cleanup.push(() => {
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      });
    }
    set({ ready: true });
    void refreshStorage(true);
    if (navigator.onLine !== false) void startSync();
  } catch (e) {
    set({ error: `Die lokale Datenbank konnte nicht geöffnet werden: ${(e as Error).message}`, ready: true });
  }
}

export async function shutdown(): Promise<void> {
  cleanup.forEach((f) => f());
  cleanup = [];
  sync?.stop();
  sync = null;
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

// ---- Einstellungen (nur lokal, werden nicht synchronisiert) ----

async function readPrefs(): Promise<Prefs> {
  try {
    const d = await getLocal().get("_local/prefs");
    return { welcomeSeen: !!d["welcomeSeen"] };
  } catch {
    return { welcomeSeen: false };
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

// ---- Entwurf des Rezept-Editors (überlebt App-Neustarts auf iOS; wird nicht synchronisiert) ----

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

// ---- Synchronisation, Anmeldung ----

export async function startSync(): Promise<void> {
  await sync?.start();
}

export async function syncNow(): Promise<{ pulled: number; pushed: number }> {
  if (!sync) throw new Error("Synchronisation nicht bereit.");
  const r = await sync.syncOnce();
  await refresh();
  return r;
}

export async function login(name: string, password: string): Promise<void> {
  await doLogin(name.trim(), password);
  set({ session: true });
  await sync?.restart();
}

export async function logout(): Promise<void> {
  sync?.stop();
  await doLogout();
  set({ session: false, sync: { ...state.sync, state: "auth", message: "Abgemeldet – Änderungen bleiben lokal." } });
}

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

/** Löscht NUR die lokale Kopie auf diesem Gerät (Server-Daten bleiben unberührt). */
export async function resetLocalCopy(): Promise<void> {
  sync?.stop();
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
