import type { DeviceInfo } from "../src/db/local.js";
import type { DB } from "../src/db/types.js";

export interface TestCouch {
  url: string;
  PouchDB: any;
  stop(): Promise<void>;
}

export async function startCouch(): Promise<TestCouch> {
  // @ts-expect-error JS-Modul ohne Typen
  const { startTestCouch } = await import("../../tools/testcouch.mjs");
  return startTestCouch();
}

let n = 0;
export function memDb(c: TestCouch, name?: string): DB {
  return new c.PouchDB(name ?? `local-${Date.now()}-${n++}`, { adapter: "memory" });
}

export function remoteDb(c: TestCouch, name = "rezepte"): DB {
  return new c.PouchDB(`${c.url}/${name}`);
}

export const devA: DeviceInfo = { id: "dev-aaaa", name: "iPhone" };
export const devB: DeviceInfo = { id: "dev-bbbb", name: "iPad" };

export async function waitFor<T>(fn: () => Promise<T | false | undefined | null> | T | false | undefined | null, ms = 15000, step = 50): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v as T;
    if (Date.now() - t0 > ms) throw new Error("Zeitüberschreitung beim Warten");
    await new Promise((r) => setTimeout(r, step));
  }
}
