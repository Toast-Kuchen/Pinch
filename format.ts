export const LANGS: { code: string; name: string }[] = [
  { code: "de", name: "Deutsch" },
  { code: "en", name: "Englisch" },
  { code: "fr", name: "Französisch" },
  { code: "it", name: "Italienisch" },
  { code: "es", name: "Spanisch" },
  { code: "pt", name: "Portugiesisch" },
  { code: "nl", name: "Niederländisch" },
  { code: "pl", name: "Polnisch" },
  { code: "tr", name: "Türkisch" },
  { code: "sv", name: "Schwedisch" },
  { code: "und", name: "Unbekannt" },
];

export const langName = (code: string): string => LANGS.find((l) => l.code === code)?.name ?? code.toUpperCase();

export function fmtMinutes(m: number | null | undefined): string {
  if (!m || m <= 0) return "";
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  if (h === 0) return `${r} Min.`;
  return r === 0 ? `${h} Std.` : `${h} Std. ${r} Min.`;
}

export function totalMinutes(t: { prepMinutes?: number | null; cookMinutes?: number | null; restMinutes?: number | null; totalMinutes?: number | null }): number {
  if (t.totalMinutes) return t.totalMinutes;
  return (t.prepMinutes ?? 0) + (t.cookMinutes ?? 0) + (t.restMinutes ?? 0);
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtBytes(n: number | undefined): string {
  if (n === undefined) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace(".", ",")} GB`;
}

export function fmtAgo(seconds: number): string {
  if (seconds < 90) return "gerade eben";
  if (seconds < 5400) return `vor ${Math.round(seconds / 60)} Min.`;
  if (seconds < 172800) return `vor ${Math.round(seconds / 3600)} Std.`;
  return `vor ${Math.round(seconds / 86400)} Tagen`;
}

export const isIos = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isStandalone = (): boolean =>
  (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
