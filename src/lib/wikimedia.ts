/**
 * Bildvorschläge für Rezepte aus Wikimedia Commons (frei lizenzierte Fotos), wie beim Titelbild in TripBase.
 *
 * Datenschutz: Beim Suchen geht nur der Suchbegriff (meist der Rezeptname) direkt vom Gerät an Wikimedia.
 * Es gibt keinen eigenen Server. Gewählte Bilder werden auf das Gerät kopiert und dort wie eigene Fotos gespeichert.
 */
import type { ImageSource } from "@rezept/shared";

export interface ImageSuggestion {
  title: string;
  /** Vorschaubild (ca. 800 px breit) – wird angezeigt und bei Auswahl gespeichert */
  thumb: string;
  /** Seite des Bildes auf Commons (Quelle, Lizenz) */
  pageUrl: string;
  width: number;
  height: number;
  author?: string;
  license?: string;
  licenseUrl?: string;
}

const API = "https://commons.wikimedia.org/w/api.php";
const BAD_TITLE = /flag|map\b|karte|logo|wappen|coat|locator|stamp|diagram|plan\b|poster|cover|menu\b|speisekarte|schild|sign\b|chart|icon|symbol|screenshot/i;

/** Rezeptname → Suchbegriff (Klammern, „Rezept“ und Satzzeichen entfernen). */
export function searchTermFor(title: string): string {
  return title
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(rezept|rezepte|einfach|einfaches|klassisch|klassische|klassischer|omas|selbstgemacht|selbstgemachte)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function plain(html: unknown): string | undefined {
  if (typeof html !== "string") return undefined;
  const t = html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
  return t || undefined;
}

interface RawPage {
  title?: string;
  imageinfo?: {
    thumburl?: string;
    descriptionurl?: string;
    mime?: string;
    width?: number;
    height?: number;
    extmetadata?: Record<string, { value?: unknown } | undefined>;
  }[];
}

/** Wertet die Antwort der Commons-Schnittstelle aus und behält nur brauchbare Fotos. */
export function parseSuggestions(json: unknown, limit = 12): ImageSuggestion[] {
  const pages = Object.values(((json as { query?: { pages?: Record<string, RawPage> } })?.query?.pages ?? {}) as Record<string, RawPage>);
  const out: ImageSuggestion[] = [];
  for (const p of pages) {
    const i = p.imageinfo?.[0];
    const title = (p.title ?? "").replace(/^(File|Datei):/i, "").replace(/\.[a-z0-9]+$/i, "");
    if (!i?.thumburl || !i.descriptionurl || !/^https:\/\//.test(i.thumburl) || !/^https:\/\//.test(i.descriptionurl)) continue;
    if (i.mime !== "image/jpeg") continue;
    const width = i.width ?? 0;
    const height = i.height ?? 0;
    if (width < 800 || height < 500 || width < height * 0.9 || width > height * 2.4) continue;
    if (BAD_TITLE.test(title)) continue;
    const meta = i.extmetadata ?? {};
    const s: ImageSuggestion = { title, thumb: i.thumburl, pageUrl: i.descriptionurl, width, height };
    const author = plain(meta["Artist"]?.value);
    const license = plain(meta["LicenseShortName"]?.value);
    const licenseUrl = plain(meta["LicenseUrl"]?.value);
    if (author) s.author = author.slice(0, 120);
    if (license) s.license = license;
    if (licenseUrl && /^https:\/\//.test(licenseUrl)) s.licenseUrl = licenseUrl;
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

export function suggestionUrl(term: string): string {
  const q = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "30",
    gsrsearch: `${term} filetype:bitmap`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    iiurlwidth: "800",
    format: "json",
    origin: "*",
  });
  return `${API}?${q.toString()}`;
}

async function timedFetch(url: string, ms: number, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Sucht Bildvorschläge. Wirft bei fehlendem Netz oder Fehlern der Schnittstelle. */
export async function searchSuggestions(term: string, signal?: AbortSignal): Promise<ImageSuggestion[]> {
  const t = term.trim();
  if (!t) return [];
  const res = await timedFetch(suggestionUrl(t), 12000, signal);
  return parseSuggestions(await res.json());
}

/** Lädt das gewählte Bild (Vorschaugröße, ca. 800 px) auf das Gerät. */
export async function downloadSuggestion(s: ImageSuggestion, signal?: AbortSignal): Promise<Blob> {
  const res = await timedFetch(s.thumb, 20000, signal);
  const blob = await res.blob();
  if (!/^image\//.test(blob.type)) throw new Error("Die Antwort war kein Bild.");
  return blob;
}

export function sourceOf(s: ImageSuggestion): ImageSource {
  return {
    kind: "search",
    provider: "Wikimedia Commons",
    pageUrl: s.pageUrl,
    title: s.title,
    ...(s.author ? { author: s.author } : {}),
    ...(s.license ? { license: s.license } : {}),
    ...(s.licenseUrl ? { licenseUrl: s.licenseUrl } : {}),
  };
}
