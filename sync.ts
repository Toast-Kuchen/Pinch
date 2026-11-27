/**
 * Synchronisation mit dem Raspberry Pi (CouchDB).
 *
 * iOS-Besonderheit: Hintergrundprozesse sind nicht zuverlässig. Daher läuft die Replikation nur,
 * solange die App sichtbar ist (live), und wird bei jedem Sichtbarwerden, bei "online" und nach
 * lokalen Änderungen neu gestartet. Es gibt keine Abhängigkeit von Background Sync.
 */
import type { DB, SyncStatus } from "./types.js";

export interface SyncDeps {
  local: DB;
  remote: DB;
  /** Anmeldestatus abfragen (true = eingeloggt) */
  checkAuth: () => Promise<boolean | "offline">;
  onStatus: (s: SyncStatus) => void;
  onChange?: () => void;
}

export class SyncManager {
  private handler: PouchDB.Replication.Sync<any> | null = null;
  private status: SyncStatus = { state: "idle", lastSyncAt: null, message: "Noch nicht synchronisiert", pending: 0 };
  private stopped = true;
  private starting = false;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly d: SyncDeps) {}

  getStatus(): SyncStatus {
    return this.status;
  }

  private set(p: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...p };
    this.d.onStatus(this.status);
  }

  /** Startet die Live-Synchronisation (idempotent). */
  async start(): Promise<void> {
    if (this.handler || this.starting) return;
    this.stopped = false;
    this.starting = true;
    this.set({ state: "starting", message: "Verbinde …" });
    try {
      const auth = await this.d.checkAuth();
      if (auth === "offline") return this.set({ state: "offline", message: "Server nicht erreichbar – Änderungen werden später übertragen." });
      if (auth === false) return this.set({ state: "auth", message: "Bitte anmelden, um zu synchronisieren." });
      if (this.stopped) return;
      this.handler = this.d.local
        .sync(this.d.remote, { live: true, retry: true, batch_size: 50, batches_limit: 4 })
        .on("change", (info) => {
          this.set({ state: "syncing", message: "Synchronisiere …" });
          if (info.direction === "pull") this.d.onChange?.();
        })
        .on("active", () => this.set({ state: "syncing", message: "Synchronisiere …" }))
        .on("paused", (err) => {
          if (err) this.set({ state: "offline", message: "Server nicht erreichbar – Änderungen werden später übertragen." });
          else this.set({ state: "synced", lastSyncAt: new Date().toISOString(), message: "Alles synchron" });
          this.d.onChange?.();
        })
        .on("denied", () => this.set({ state: "error", message: "Ein Dokument wurde vom Server abgelehnt." }))
        .on("error", (err: any) => {
          this.handler = null;
          if (err?.status === 401 || err?.status === 403) this.set({ state: "auth", message: "Anmeldung abgelaufen – bitte erneut anmelden." });
          else this.set({ state: "error", message: `Synchronisationsfehler: ${err?.message ?? err}` });
        });
      // Fehler werden über das "error"-Ereignis gemeldet; das Versprechen selbst darf keine "unhandled rejection" auslösen
      this.handler.catch(() => undefined);
    } finally {
      this.starting = false;
    }
  }

  stop(message = "Pausiert"): void {
    this.stopped = true;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.handler?.cancel();
    this.handler = null;
    if (this.status.state !== "auth") this.set({ state: "paused", message });
  }

  restart(): Promise<void> {
    this.stop();
    return this.start();
  }

  /** Einmaliger Abgleich (für den Knopf "Jetzt synchronisieren"); gibt Zusammenfassung zurück. */
  async syncOnce(): Promise<{ pulled: number; pushed: number }> {
    const auth = await this.d.checkAuth();
    if (auth === "offline") throw new Error("Der Server ist nicht erreichbar.");
    if (auth === false) {
      this.set({ state: "auth", message: "Bitte anmelden, um zu synchronisieren." });
      throw new Error("Bitte zuerst anmelden.");
    }
    const live = !!this.handler;
    this.handler?.cancel();
    this.handler = null;
    this.set({ state: "syncing", message: "Synchronisiere …" });
    const r = await this.d.local.sync(this.d.remote, { batch_size: 50 });
    this.set({ state: "synced", lastSyncAt: new Date().toISOString(), message: "Alles synchron" });
    this.d.onChange?.();
    if (live || !this.stopped) {
      this.stopped = false;
      void this.start();
    }
    return { pulled: r.pull?.docs_read ?? 0, pushed: r.push?.docs_written ?? 0 };
  }
}

/** Prüft die CouchDB-Sitzung über die Same-Origin-Route /db/_session. */
export async function checkSession(origin = ""): Promise<boolean | "offline"> {
  try {
    const r = await fetch(`${origin}/db/_session`, { credentials: "include", headers: { Accept: "application/json" } });
    if (!r.ok) return r.status >= 500 ? "offline" : false;
    const b = (await r.json()) as { userCtx?: { name?: string | null } };
    return !!b.userCtx?.name;
  } catch {
    return "offline";
  }
}

export async function login(name: string, password: string, origin = ""): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`${origin}/db/_session`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ name, password }),
    });
  } catch {
    throw new Error("Der Server ist nicht erreichbar. Bist du im Heimnetz?");
  }
  if (r.status === 401) throw new Error("Benutzername oder Passwort ist falsch.");
  if (!r.ok) throw new Error(`Anmeldung fehlgeschlagen (HTTP ${r.status}).`);
}

export async function logout(origin = ""): Promise<void> {
  await fetch(`${origin}/db/_session`, { method: "DELETE", credentials: "include" }).catch(() => undefined);
}
