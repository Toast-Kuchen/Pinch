import type PouchDBType from "pouchdb-browser";

/** Eine PouchDB-Datenbank (lokal oder remote). */
export type DB = PouchDB.Database<any>;
export type PouchCtor = typeof PouchDBType;

export type SyncState = "idle" | "starting" | "syncing" | "synced" | "offline" | "auth" | "error" | "paused";

export interface SyncStatus {
  state: SyncState;
  lastSyncAt: string | null;
  message: string;
  pending: number;
}

export interface ConflictInfo {
  id: string;
  type: string;
  title: string;
  winnerRev: string;
  otherRevs: string[];
}
