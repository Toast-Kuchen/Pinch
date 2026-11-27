/** Minimaler Hash-Router (#/pfad). Funktioniert ohne Serverkonfiguration und im installierten iOS-Modus. */
import { useEffect, useState } from "react";

export interface Route {
  segments: string[];
  query: URLSearchParams;
  path: string;
}

function parse(): Route {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [p = "/", q = ""] = raw.split("?");
  const segments = p.split("/").filter(Boolean).map((s) => decodeURIComponent(s));
  return { segments, query: new URLSearchParams(q), path: "/" + segments.join("/") };
}

export function useRoute(): Route {
  const [r, setR] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setR(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export function href(...segments: string[]): string {
  return "#/" + segments.map((s) => encodeURIComponent(s)).join("/");
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const target = to.startsWith("#") ? to : "#" + to;
  if (opts.replace) location.replace(target);
  else location.hash = target;
}

export function back(fallback = "/"): void {
  if (history.length > 1) history.back();
  else navigate(fallback);
}
