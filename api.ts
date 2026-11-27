/** Zugriff auf die Server-Funktionen (Import, OCR, Bildsuche, Übersetzung). Alles optional: Die App läuft auch ohne. */
import type { DuplicateMatch, RecipeDraft } from "@rezept/shared";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
  /** true, wenn der Server nicht erreicht wurde (offline / Heimnetz verlassen). */
  get offline(): boolean {
    return this.status === 0;
  }
}

export interface Capabilities {
  version: string;
  apiVersion: number;
  ocr: { available: boolean; languages: string[] };
  pdf: { available: boolean; scans: boolean };
  translate: { provider: string; available: boolean };
  imageSearch: boolean;
  webImport: boolean;
}

export interface ImportResult {
  draft: RecipeDraft;
  duplicates?: DuplicateMatch[];
  ocrText?: string;
  pages?: number;
  usedOcr?: boolean;
  imageCandidates?: string[];
  pageUrl?: string;
  method?: string;
}

export interface ImageHit {
  provider: "openverse" | "wikimedia";
  title: string;
  thumbUrl: string;
  url: string;
  pageUrl: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
}

async function request(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 30_000, ...rest } = init;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  const outer = rest.signal;
  outer?.addEventListener("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(path, { credentials: "include", ...rest, signal: ctrl.signal });
  } catch (e) {
    if (outer?.aborted) throw new ApiError("Abgebrochen.", 0, "aborted");
    if ((e as Error).name === "AbortError") throw new ApiError("Der Server antwortet nicht rechtzeitig.", 0, "timeout");
    throw new ApiError("Der Server ist nicht erreichbar. Bist du im Heimnetz? Die App funktioniert weiter offline.", 0, "offline");
  } finally {
    clearTimeout(t);
  }
  if (!res.ok) {
    let msg = `Fehler ${res.status}`;
    let code = "error";
    try {
      const b = (await res.json()) as { message?: string; error?: string };
      if (b.message) msg = b.message;
      if (b.error) code = b.error;
    } catch {
      /* keine JSON-Antwort */
    }
    if (res.status === 401) {
      msg = "Bitte zuerst anmelden (Einstellungen).";
      code = "unauthorized";
    }
    throw new ApiError(msg, res.status, code);
  }
  return res;
}

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  async capabilities(): Promise<Capabilities> {
    return (await request("/api/capabilities", { timeoutMs: 8000 })).json();
  },
  async health(): Promise<{ ok: boolean; version: string; couchdb: boolean }> {
    return (await request("/api/health", { timeoutMs: 8000 })).json();
  },
  async importUrl(url: string, signal?: AbortSignal): Promise<ImportResult> {
    return (await request("/api/import/url", { ...json({ url }), signal, timeoutMs: 60_000 })).json();
  },
  async importImages(files: Blob[], language: string | undefined, signal?: AbortSignal): Promise<ImportResult> {
    const fd = new FormData();
    files.forEach((f, i) => fd.append("file", f, `seite-${i + 1}.jpg`));
    if (language) fd.append("language", language);
    return (await request("/api/import/image", { method: "POST", body: fd, signal, timeoutMs: 180_000 })).json();
  },
  async importPdf(file: Blob, language: string | undefined, signal?: AbortSignal): Promise<ImportResult> {
    const fd = new FormData();
    fd.append("file", file, "rezept.pdf");
    if (language) fd.append("language", language);
    return (await request("/api/import/pdf", { method: "POST", body: fd, signal, timeoutMs: 240_000 })).json();
  },
  async translate(texts: string[], from: string, to: string): Promise<{ translations: string[]; provider: string }> {
    return (await request("/api/translate", { ...json({ texts, from, to }), timeoutMs: 120_000 })).json();
  },
  async searchImages(q: string, signal?: AbortSignal): Promise<{ hits: ImageHit[]; errors: string[] }> {
    return (await request(`/api/images/search?q=${encodeURIComponent(q)}`, { signal, timeoutMs: 40_000 })).json();
  },
  /** Lädt ein Bild über den Server (SSRF-geschützt), damit es lokal gespeichert werden kann. */
  async fetchImage(url: string): Promise<Blob> {
    return (await request(`/api/images/fetch?url=${encodeURIComponent(url)}`, { timeoutMs: 60_000 })).blob();
  },
  async backupStatus(): Promise<{ available: boolean; status?: Record<string, unknown>; fileAgeSeconds?: number }> {
    return (await request("/api/backup/status", { timeoutMs: 8000 })).json();
  },
};
