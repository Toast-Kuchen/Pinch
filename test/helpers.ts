import { createRequire } from "node:module";
import type { DeviceInfo } from "../src/db/local.js";
import type { DB } from "../src/db/types.js";

/** PouchDB mit Speicher-Adapter (kein Browser, kein Server nötig) samt Abfragen und Replikation zwischen Datenbanken. */
const require = createRequire(import.meta.url);
const PouchDB = require("pouchdb-core")
  .plugin(require("pouchdb-adapter-memory"))
  .plugin(require("pouchdb-mapreduce"))
  .plugin(require("pouchdb-replication"));

let n = 0;
/** Eine frische, leere Datenbank im Arbeitsspeicher (jede mit eigenem Namen, damit sich Tests nicht stören). */
export function memDb(name?: string): DB {
  return new PouchDB(name ?? `test-${Date.now()}-${n++}`, { adapter: "memory" });
}

export const devA: DeviceInfo = { id: "dev-aaaa", name: "iPhone" };
export const devB: DeviceInfo = { id: "dev-bbbb", name: "iPad" };
