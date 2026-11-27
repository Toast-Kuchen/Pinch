import { useEffect, useMemo, useRef, useState } from "react";
import { findDuplicates, parseRecipeText, type DuplicateMatch, type ImageSource, type RecipeDraft } from "@rezept/shared";
import { useApp } from "../db/store.js";
import { Header, Icon, Spinner, toast, type IconName } from "../components/index.js";
import { ApiError, api, type Capabilities, type ImportResult } from "../lib/api.js";
import { draftToRecipe } from "../lib/draft.js";
import { LANGS } from "../lib/format.js";
import { prepareForOcr, prepareImage } from "../lib/images.js";
import { href, navigate } from "../lib/router.js";
import type { PreparedImage } from "../db/ops.js";
import { RecipeForm } from "./RecipeForm.js";

type Mode = "photo" | "pdf" | "web" | "text";

const MODES: { id: Mode; label: string; icon: IconName }[] = [
  { id: "photo", label: "Foto / Scan", icon: "camera" },
  { id: "pdf", label: "PDF", icon: "file" },
  { id: "web", label: "Webseite", icon: "link" },
  { id: "text", label: "Text", icon: "text" },
];

interface Stage {
  draft: RecipeDraft;
  duplicates: DuplicateMatch[];
  ocrText?: string;
  images: { prepared: PreparedImage; source: ImageSource }[];
  webImages?: { urls: string[]; pageUrl: string; title?: string };
  key: number;
}

export function ImportPage() {
  const app = useApp();
  const [mode, setMode] = useState<Mode>("photo");
  const [lang, setLang] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [keepPhoto, setKeepPhoto] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [caps, setCaps] = useState<Capabilities | null | undefined>(undefined);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const previews = useMemo(() => files.filter((f) => f.type.startsWith("image/")).map((f) => ({ name: f.name, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);
  useEffect(() => {
    let alive = true;
    api.capabilities().then((c) => alive && setCaps(c)).catch(() => alive && setCaps(null));
    return () => { alive = false; };
  }, []);

  // Wichtig: Dateien VOR dem Zurücksetzen des Eingabefelds auslesen (React führt den Updater erst später aus)
  const addFiles = (input: HTMLInputElement) => {
    const picked = Array.from(input.files ?? []);
    input.value = "";
    setFiles((f) => [...f, ...picked]);
  };

  const offline = !app.online || caps === null;
  const needsServer = mode !== "text";

  const finish = async (res: ImportResult, images: Stage["images"]) => {
    // Duplikate werden gegen die LOKALE Kopie geprüft (funktioniert auch bei schlechter Verbindung)
    const dups = findDuplicates({ title: res.draft.title, ingredients: res.draft.ingredients, source: res.draft.source }, app.recipes);
    const web = res.imageCandidates?.length ? { urls: res.imageCandidates, pageUrl: res.pageUrl ?? res.draft.source.url ?? "", ...(res.draft.title ? { title: res.draft.title } : {}) } : undefined;
    setStage({ draft: res.draft, duplicates: dups, ...(res.ocrText ? { ocrText: res.ocrText } : {}), images, ...(web ? { webImages: web } : {}), key: ++counter.current });
  };

  const run = async () => {
    setError(null);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    try {
      if (mode === "text") {
        if (text.trim().length < 10) throw new Error("Bitte einen Rezepttext einfügen.");
        setBusy("Text wird ausgewertet …");
        const draft = parseRecipeText(text, { sourceKind: "text", ...(lang ? { language: lang } : {}) });
        await finish({ draft }, []);
      } else if (mode === "web") {
        if (!/^https?:\/\//i.test(url.trim())) throw new Error("Bitte eine vollständige Adresse mit http:// oder https:// eingeben.");
        setBusy("Webseite wird geladen und ausgewertet …");
        await finish(await api.importUrl(url.trim(), signal), []);
      } else if (mode === "pdf") {
        const f = files[0];
        if (!f) throw new Error("Bitte eine PDF-Datei wählen.");
        setBusy("PDF wird gelesen (bei Scans mit Texterkennung – das kann etwas dauern) …");
        await finish(await api.importPdf(f, lang || undefined, signal), []);
      } else {
        if (!files.length) throw new Error("Bitte mindestens ein Foto wählen oder aufnehmen.");
        setBusy("Fotos werden vorbereitet …");
        const blobs = await Promise.all(files.map((f) => prepareForOcr(f)));
        setBusy("Text wird erkannt (OCR auf dem Heimserver) – das kann bis zu einer Minute dauern …");
        const res = await api.importImages(blobs, lang || undefined, signal);
        const images: Stage["images"] = [];
        if (keepPhoto) {
          for (const f of files.slice(0, 3)) images.push({ prepared: await prepareImage(f), source: { kind: "scan", title: "Importiertes Foto" } });
        }
        await finish(res, images);
      }
    } catch (e) {
      if ((e as ApiError).code === "aborted") setError("Abgebrochen.");
      else setError((e as Error).message);
    } finally {
      setBusy(null);
      abort.current = null;
    }
  };

  if (stage) {
    const recipe = draftToRecipe(stage.draft, app.categories);
    return (
      <div className="page">
        <Header title="Import prüfen" back={() => setStage(null)} sub="Bitte alles kontrollieren und bei Bedarf korrigieren – erst dann wird gespeichert." />
        <ImportNotes stage={stage} />
        <RecipeForm
          key={stage.key}
          initial={recipe}
          isNew
          draftKey="import"
          initialImages={stage.images}
          {...(stage.webImages ? { webImages: stage.webImages } : {})}
          onSaved={(r) => { toast("Rezept gespeichert.", "ok"); navigate(`/rezept/${encodeURIComponent(r._id)}`, { replace: true }); }}
          onCancel={() => setStage(null)}
        />
      </div>
    );
  }

  const tabHint = mode === "photo" ? caps && !caps.ocr.available : mode === "pdf" ? caps && !caps.pdf.available : false;

  return (
    <div className="page">
      <Header title="Rezept importieren" sub="Aus Foto, PDF, Webseite oder Text – du kontrollierst das Ergebnis vor dem Speichern." />
      <div className="tabs" role="tablist" aria-label="Importart">
        {MODES.map((m) => (
          <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => { setMode(m.id); setError(null); setFiles([]); }} data-testid={`tab-${m.id}`}>
            <Icon name={m.icon} size={18} /> {m.label}
          </button>
        ))}
      </div>

      {needsServer && offline && (
        <p className="banner warn" role="status">
          Für Foto, PDF und Webseite braucht die App die Verbindung zum Heimserver. Gerade ist er nicht erreichbar – du kannst aber jederzeit Text einfügen („Text“) oder das Rezept von Hand anlegen.
        </p>
      )}
      {tabHint && <p className="banner warn">Auf dem Server ist diese Funktion nicht verfügbar (Tesseract/Poppler fehlen). Siehe Fehlersuche in der Anleitung.</p>}

      <section className="card">
        {mode === "photo" && (
          <>
            <p className="muted">Fotografiere die Rezeptseite gerade und bei gutem Licht. Mehrere Seiten werden zusammengefügt.</p>
            <div className="row wrap">
              <label className="btn file-btn"><Icon name="camera" size={18} /> Foto aufnehmen
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target); }} />
              </label>
              <label className="btn file-btn"><Icon name="image" size={18} /> Aus Fotos / Dateien
                <input type="file" accept="image/*" multiple hidden data-testid="import-files" onChange={(e) => { addFiles(e.target); }} />
              </label>
            </div>
            {previews.length > 0 && (
              <ul className="previews">
                {previews.map((p, i) => (
                  <li key={p.url}>
                    <img src={p.url} alt={`Seite ${i + 1}`} />
                    <button className="btn ghost small-btn" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}>Entfernen</button>
                  </li>
                ))}
              </ul>
            )}
            <label className="check"><input type="checkbox" checked={keepPhoto} onChange={(e) => setKeepPhoto(e.target.checked)} /> <span>Foto zusätzlich als Bild beim Rezept speichern</span></label>
          </>
        )}
        {mode === "pdf" && (
          <>
            <p className="muted">PDF mit Text oder eingescannte Seiten (maximal 25 MB).</p>
            <label className="btn file-btn"><Icon name="file" size={18} /> PDF wählen
              <input type="file" accept="application/pdf,.pdf" hidden data-testid="import-pdf" onChange={(e) => { setFiles(Array.from(e.target.files ?? []).slice(0, 1)); e.target.value = ""; }} />
            </label>
            {files[0] && <p>{files[0].name} ({Math.round(files[0].size / 1024)} KB)</p>}
          </>
        )}
        {mode === "web" && (
          <>
            <label className="label" htmlFor="imp-url">Adresse der Rezeptseite</label>
            <input id="imp-url" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <p className="muted small">Der Heimserver lädt die Seite (nur öffentliche Internetadressen) und liest strukturierte Rezeptdaten aus. Die Quelle wird beim Rezept vermerkt.</p>
          </>
        )}
        {mode === "text" && (
          <>
            <label className="label" htmlFor="imp-text">Rezepttext einfügen</label>
            <textarea id="imp-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Käsekuchen\nFür 8 Portionen\n\nZutaten:\n500 g Quark\n3 Eier\n\nZubereitung:\n1. Alles verrühren …"} />
            <p className="muted small">Funktioniert komplett auf deinem Gerät – auch offline.</p>
          </>
        )}
        {mode !== "web" && (
          <div className="field">
            <label htmlFor="imp-lang">Sprache des Rezepts</label>
            <select id="imp-lang" value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="">automatisch erkennen</option>
              {LANGS.filter((l) => l.code !== "und").map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
        )}
        {busy ? (
          <div className="col">
            <Spinner label={busy} />
            <button className="btn" onClick={() => abort.current?.abort()}>Abbrechen</button>
          </div>
        ) : (
          <button className="btn primary" disabled={needsServer && offline} onClick={() => void run()} data-testid="import-run">
            {mode === "text" ? "Text auswerten" : mode === "web" ? "Seite einlesen" : mode === "pdf" ? "PDF einlesen" : "Text erkennen"}
          </button>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
      </section>
      <p className="muted small">Lieber von Hand? <a href={href("neu")}>Neues Rezept anlegen</a></p>
    </div>
  );
}

function ImportNotes({ stage }: { stage: Stage }) {
  const [showOcr, setShowOcr] = useState(false);
  const { draft, duplicates } = stage;
  const pct = Math.round(draft.confidence * 100);
  return (
    <>
      <div className="banner info" role="status">
        Automatisch erkannt (Sicherheit ca. {pct} %). Bitte prüfe Titel, Mengen, Einheiten und Schritte.
      </div>
      {draft.warnings.length > 0 && (
        <ul className="banner warn" aria-label="Hinweise zur Erkennung">
          {draft.warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {duplicates.length > 0 && (
        <div className="banner warn" role="alert" data-testid="duplicates">
          <strong>Mögliche Duplikate in deiner Sammlung:</strong>
          <ul>
            {duplicates.map((d) => (
              <li key={d.id}>
                <a href={href("rezept", d.id)} target="_blank" rel="noopener">{d.title}</a> – {d.level} ({d.reasons.join(", ")})
              </li>
            ))}
          </ul>
          <span className="small">Du kannst trotzdem speichern, wenn es ein anderes Rezept ist.</span>
        </div>
      )}
      {stage.ocrText && (
        <details className="card" open={showOcr} onToggle={(e) => setShowOcr((e.target as HTMLDetailsElement).open)}>
          <summary>Erkannter Rohtext anzeigen</summary>
          <pre className="ocr-text">{stage.ocrText}</pre>
        </details>
      )}
    </>
  );
}
