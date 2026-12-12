import { useCallback, useEffect, useRef, useState } from "react";
import type { ImageSource } from "@rezept/shared";
import { Icon, Sheet, Spinner, toast } from "../components/index.js";
import { downloadSuggestion, searchSuggestions, searchTermFor, sourceOf, type ImageSuggestion } from "../lib/wikimedia.js";

/** Nimmt ein Bild entgegen (Foto oder Vorschlag) und legt es am Rezept ab. */
export type AddImage = (blob: Blob, source: ImageSource) => Promise<void>;

type SearchState =
  | { status: "idle"; items: ImageSuggestion[] }
  | { status: "loading"; items: ImageSuggestion[] }
  | { status: "done"; items: ImageSuggestion[] }
  | { status: "error"; items: ImageSuggestion[]; message: string };

/** Bildvorschläge aus Wikimedia Commons; die Auswahl trifft der Nutzer (Verfahren wie das Titelbild in TripBase). */
export function ImagePickerSheet({ title, onAdd, onClose }: { title: string; onAdd: AddImage; onClose: () => void }) {
  const [term, setTerm] = useState(() => searchTermFor(title));
  const [state, setState] = useState<SearchState>({ status: "idle", items: [] });
  const [picking, setPicking] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);

  const search = useCallback(async (t: string) => {
    ctl.current?.abort();
    if (!t.trim()) {
      setState({ status: "idle", items: [] });
      return;
    }
    if (!navigator.onLine) {
      setState({ status: "error", items: [], message: "Du bist offline. Vorschläge gibt es nur mit Netz. Du kannst ein eigenes Foto wählen." });
      return;
    }
    const c = new AbortController();
    ctl.current = c;
    setState({ status: "loading", items: [] });
    try {
      const items = await searchSuggestions(t, c.signal);
      if (!c.signal.aborted) setState({ status: "done", items });
    } catch {
      if (!c.signal.aborted) setState({ status: "error", items: [], message: "Die Vorschläge konnten nicht geladen werden. Prüfe die Verbindung oder wähle ein eigenes Foto." });
    }
  }, []);

  useEffect(() => {
    void search(term);
    return () => ctl.current?.abort();
    // nur beim Öffnen automatisch suchen (danach über „Suchen“)
  }, []);

  const pick = async (s: ImageSuggestion) => {
    setPicking(s.thumb);
    try {
      const blob = await downloadSuggestion(s);
      await onAdd(blob, sourceOf(s));
      onClose();
    } catch (e) {
      toast((e as Error).message && !/abort|fetch|HTTP/i.test((e as Error).message) ? (e as Error).message : "Das Bild konnte nicht geladen werden.", "error");
      setPicking(null);
    }
  };

  return (
    <Sheet title="Bild vorschlagen" onClose={onClose} wide>
      <div className="row">
        <input
          className="grow"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(term); } }}
          placeholder="Suchbegriff, z. B. Käsekuchen"
          aria-label="Suchbegriff"
          enterKeyHint="search"
          data-testid="image-term"
        />
        <button type="button" className="btn primary" onClick={() => void search(term)} data-testid="image-search">Suchen</button>
      </div>
      <p className="muted small">Fotos von Wikimedia Commons. Dafür geht nur der Suchbegriff an Wikimedia. Das gewählte Bild wird auf dem Gerät gespeichert, Urheber und Lizenz werden mitgespeichert.</p>
      {state.status === "loading" && <Spinner label="Suche Bilder …" />}
      {state.status === "error" && <p className="warn-text" role="alert">{state.message}</p>}
      {state.status === "done" && state.items.length === 0 && <p className="muted">Keine passenden Fotos gefunden. Probiere einen anderen Suchbegriff (auch englisch) oder wähle ein eigenes Foto.</p>}
      {state.items.length > 0 && (
        <div className="suggest-grid" data-testid="image-suggestions">
          {state.items.map((s) => (
            <button key={s.thumb} type="button" className="suggest" disabled={!!picking} onClick={() => void pick(s)} aria-label={`Bild übernehmen: ${s.title}`}>
              <img src={s.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {picking === s.thumb && <span className="suggest-busy"><Spinner /></span>}
            </button>
          ))}
        </div>
      )}
      <div className="row wrap">
        <button type="button" className="btn" onClick={onClose}>Schließen</button>
      </div>
    </Sheet>
  );
}

/** Drei Wege zu einem Bild: Vorschläge, Foto aufnehmen, aus den Fotos wählen. */
export function ImageAddButtons({ title, onAdd }: { title: string; onAdd: AddImage }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const onFiles = async (list: FileList | null, kind: ImageSource["kind"]) => {
    const files = Array.from(list ?? []); // sofort kopieren: das Eingabefeld wird gleich geleert
    if (!files.length) return;
    setBusy(true);
    try {
      for (const f of files) await onAdd(f, { kind });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="row wrap">
        <button type="button" className="btn" onClick={() => setOpen(true)} data-testid="image-suggest"><Icon name="search" size={18} /> Bild vorschlagen</button>
        <label className="btn file-btn"><Icon name="camera" size={18} /> Foto aufnehmen
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onFiles(e.target.files, "camera"); e.target.value = ""; }} />
        </label>
        <label className="btn file-btn"><Icon name="image" size={18} /> Aus Fotos wählen
          <input type="file" accept="image/*" multiple hidden data-testid="image-input" onChange={(e) => { void onFiles(e.target.files, "upload"); e.target.value = ""; }} />
        </label>
        {busy && <Spinner label="Verarbeite Bild …" />}
      </div>
      {open && <ImagePickerSheet title={title} onAdd={onAdd} onClose={() => setOpen(false)} />}
    </>
  );
}
