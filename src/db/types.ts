import type PouchDBType from "pouchdb-browser";

/** Eine PouchDB-Datenbank (die lokale auf dem Gerät). */
export type DB = PouchDB.Database<any>;
export type PouchCtor = typeof PouchDBType;

export interface ConflictInfo {
  id: string;
  type: string;
  title: string;
  winnerRev: string;
  otherRevs: string[];
}
