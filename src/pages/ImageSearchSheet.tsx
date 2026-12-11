import { useEffect, useRef, useState } from "react";
import type { ImageSource } from "@rezept/shared";
import { Sheet, Spinner, toast } from "../components/index.js";
import { ApiError, api, type ImageHit } from "../lib/api.js";

export function ImageSearchSheet({ initialQuery, onPick, onClose }: { initialQuery: string; onPick: (blob: Blob, source: ImageSource) => Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState(initialQuery);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [hits, setHits] = useState<ImageHit[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const search = async () => {
    if (q.trim().length < 2) return;
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    setBusy(true);
    setError(null);
    try {
      const r = await api.searchImages(q.trim(), ctrl.current.signal);
      setHits(r.hits);
      setErrors(r.errors);
    } catch (e) {
      if ((e as ApiError).code !== "aborted") setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pick = async (h: ImageHit) => {
    setPicking(h.url);
    try {
      const blob = await api.fetchImage(h.url);
      await onPick(blob, {
        kind: "search",
        provider: h.provider,
        url: h.url,
        pageUrl: h.pageUrl,
        title: h.title,
        ...(h.author ? { author: h.author } : {}),
        ...(h.license ? { license: h.license } : {}),
        ...(h.licenseUrl ? { licenseUrl: h.licenseUrl } : {}),
      });
      toast("Bild übernommen – Quelle und Lizenz sind gespeichert.", "ok");
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setPicking(null);
    }
  };

  return (
    <Sheet title="Bild suchen" onClose={onClose} wide>
      <p className="muted small">Suche in Openverse und Wikimedia Commons (frei lizenzierte Bilder). Urheber und Lizenz werden beim Rezept gespeichert. Die Suche läuft über deinen Heimserver und braucht Internet.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input className="grow" type="search" aria-label="Bildsuche" value={q} onChange={(e) => setQ(e.target.value)} placeholder="z. B. Käsekuchen" />
        <button className="btn primary" type="submit" disabled={busy}>Suchen</button>
      </form>
      {busy && <Spinner label="Suche läuft …" />}
      {error && <p className="error-text" role="alert">{error}</p>}
      {errors.length > 0 && <p className="muted small">Hinweis: {errors.join(" · ")}</p>}
      {hits && hits.length === 0 && !busy && <p className="muted">Keine Bilder gefunden.</p>}
      <ul className="hits">
        {hits?.map((h) => (
          <li key={h.url} className="hit">
            <button className="hit-btn" disabled={!!picking} onClick={() => void pick(h)} aria-label={`Bild übernehmen: ${h.title}`}>
              <img src={`/api/images/fetch?url=${encodeURIComponent(h.thumbUrl)}`} alt={h.title} loading="lazy" />
            </button>
            <div className="small">
              <div className="clip" title={h.title}>{h.title}</div>
              <div className="muted clip">{[h.author, h.license, h.provider].filter(Boolean).join(" · ")}</div>
              {picking === h.url && <Spinner label="Lade …" />}
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
