/**
 * Hilfen für einen robusten Start. Safari auf dem iPhone lässt IndexedDB-Anfragen manchmal ohne Fehlermeldung
 * hängen (Anfrage bleibt „pending“). Damit man dann nicht nur einen Startbildschirm sieht, gibt es hier
 * Zeitlimits, einen Aufwärm-Aufruf, einen einmaligen automatischen Neustart und eine kleine Selbstprüfung.
 */
import { APP_VERSION } from "@rezept/shared";

/** Nach dieser Zeit gilt der Start als „zu langsam“: Schritt und Selbstprüfung werden angezeigt. */
export const SLOW_START_S = 6;
/** Nach dieser Zeit wird einmal automatisch neu geladen (hilft bei hängender erster IndexedDB-Anfrage). */
export const AUTO_RETRY_S = 12;

export class StepTimeout extends Error {
  step: string;
  ms: number;
  constructor(step: string, ms: number) {
    super(`Zeitüberschreitung bei „${step}“ (nach ${Math.round(ms / 1000)} s)`);
    this.name = "StepTimeout";
    this.step = step;
    this.ms = ms;
  }
}

/** Bricht das Warten nach `ms` ab (die eigentliche Anfrage läuft weiter, ihr Ergebnis wird ignoriert). */
export function withTimeout<T>(p: Promise<T>, ms: number, step: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new StepTimeout(step, ms)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

// ---- Rohe IndexedDB-Hilfen (ohne PouchDB) ----

function openRaw(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("s");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Öffnen fehlgeschlagen"));
    req.onblocked = () => reject(new Error("Öffnen blockiert"));
  });
}

function putRaw(db: IDBDatabase, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("s", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Schreiben fehlgeschlagen"));
    tx.onabort = () => reject(tx.error ?? new Error("Schreiben abgebrochen"));
    tx.objectStore("s").put(value, "k");
  });
}

/**
 * Bekannter Kniff gegen die hängende erste IndexedDB-Anfrage auf iOS: vorher eine unwichtige Datenbank öffnen.
 * Wartet höchstens kurz; Fehler und Zeitüberschreitung sind egal.
 */
export async function warmUpIndexedDb(ms = 2500): Promise<void> {
  try {
    if (typeof indexedDB === "undefined") return;
    const db = await withTimeout(openRaw("pinch-warmup"), ms, "Aufwärmen");
    db.close();
  } catch {
    /* absichtlich ignoriert */
  }
}

// ---- Selbstprüfung ----

export interface ProbeResult {
  name: string;
  status: "ok" | "fehler" | "hängt";
  ms: number;
  detail?: string;
}

async function timed<T>(name: string, ms: number, fn: () => Promise<T>): Promise<{ probe: ProbeResult; value?: T }> {
  const t0 = performance.now();
  const took = () => Math.round(performance.now() - t0);
  try {
    const value = await withTimeout(fn(), ms, name);
    return { probe: { name, status: "ok", ms: took() }, value };
  } catch (e) {
    if (e instanceof StepTimeout) return { probe: { name, status: "hängt", ms: took() } };
    const err = e as { name?: string; message?: string };
    return { probe: { name, status: "fehler", ms: took(), detail: `${err.name ?? "Fehler"}: ${err.message ?? ""}`.trim() } };
  }
}

/**
 * Prüft ohne PouchDB, was IndexedDB auf diesem Gerät kann: Öffnen, Text, Blob und Bytes speichern.
 * Das Ergebnis zeigt, ob die Datenbank grundsätzlich hängt oder nur das Speichern von Blobs scheitert.
 */
export async function runProbes(limitMs = 5000): Promise<ProbeResult[]> {
  if (typeof indexedDB === "undefined") return [{ name: "IndexedDB vorhanden", status: "fehler", ms: 0, detail: "nicht verfügbar" }];
  const results: ProbeResult[] = [];
  const opened = await timed("IndexedDB öffnen", limitMs, () => openRaw("pinch-probe"));
  results.push(opened.probe);
  const db = opened.value;
  if (db) {
    results.push((await timed("Text speichern", limitMs, () => putRaw(db, "x"))).probe);
    results.push((await timed("Bytes speichern", limitMs, () => putRaw(db, new Uint8Array([1, 2, 3]).buffer))).probe);
    results.push((await timed("Blob speichern", limitMs, () => putRaw(db, new Blob(["x"])))).probe);
    db.close();
    try {
      indexedDB.deleteDatabase("pinch-probe");
    } catch {
      /* egal */
    }
  }
  return results;
}

export function describeEnvironment(): string[] {
  const nav = navigator as Navigator & { standalone?: boolean };
  const installed = nav.standalone === true || (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches);
  return [
    `App-Version: ${APP_VERSION}`,
    `Start: ${installed ? "installiert (Home-Bildschirm)" : "im Browser-Tab"}`,
    `Service Worker: ${navigator.serviceWorker?.controller ? "aktiv" : "nicht aktiv"}`,
    `Browser: ${navigator.userAgent}`,
  ];
}

export function formatProbe(p: ProbeResult): string {
  const s = p.status === "ok" ? `ok (${p.ms} ms)` : p.status === "hängt" ? `antwortet nicht (> ${Math.round(p.ms / 1000)} s)` : `Fehler: ${p.detail ?? "unbekannt"}`;
  return `${p.name}: ${s}`;
}

// ---- Einmaliger automatischer Neustart ----

const RETRY_KEY = "pinch-start-retry";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function hasAutoRetried(): boolean {
  return storage()?.getItem(RETRY_KEY) === "1";
}

/** Lädt die Seite genau einmal neu (pro Sitzung). Gibt zurück, ob neu geladen wird. */
export function autoRetryOnce(): boolean {
  const s = storage();
  if (!s || hasAutoRetried()) return false;
  try {
    s.setItem(RETRY_KEY, "1");
  } catch {
    return false;
  }
  location.reload();
  return true;
}

export function clearAutoRetry(): void {
  try {
    storage()?.removeItem(RETRY_KEY);
  } catch {
    /* egal */
  }
}
