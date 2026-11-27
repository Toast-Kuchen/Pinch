import PouchDB from "pouchdb-browser";
import { DB_NAME } from "@rezept/shared";
import type { DB } from "./types.js";

export function openLocalDb(name: string = DB_NAME): DB {
  return new PouchDB(name, { auto_compaction: true });
}

export function openRemoteDb(origin: string = location.origin): DB {
  return new PouchDB(`${origin}/db/${DB_NAME}`, {
    skip_setup: true,
    fetch: (url, opts) => fetch(url as string, { ...(opts as RequestInit), credentials: "include" }),
  });
}

export interface DeviceInfo {
  id: string;
  name: string;
}

/** Eindeutige, nicht replizierte Geräte-ID (_local-Dokumente werden nie synchronisiert). */
export async function getDevice(db: DB): Promise<DeviceInfo> {
  try {
    const d = await db.get("_local/device");
    return { id: d.id as string, name: d.name as string };
  } catch {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const id = "dev-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const info = { id, name: `Gerät ${id.slice(-4)}` };
    await db.put({ _id: "_local/device", ...info });
    return info;
  }
}

export async function setDeviceName(db: DB, name: string): Promise<DeviceInfo> {
  const cur = await db.get("_local/device");
  const next = { ...cur, name: name.trim() || cur.name };
  await db.put(next);
  return { id: next.id as string, name: next.name as string };
}
