import { useEffect, useRef, useState } from "react";
import { AI_IMPORT_PROMPT, cleanScanText, findDuplicates, ocrUsable, pagesLabel, parseRecipeJson, parseRecipeText, type DuplicateMatch, type RecipeDraft, type SourceKind } from "@rezept/shared";
import { useApp } from "../db/store.js";
import { BusyDialog, CropSheet, Header, Icon, toast, type CropResult } from "../components/index.js";
import { copyText } from "../lib/clipboard.js";
import { draftToRecipe } from "../lib/draft.js";
import { LANGS } from "../lib/format.js";
import { isAbort, loadBitmap, readImage, type Source } from "../lib/ocr.js";
import { readPdf } from "../lib/pdf.js";
import { href, navigate } from "../lib/router.js";
import { RecipeForm } from "./RecipeForm.js";

interface Stage {
  draft: RecipeDraft;
  duplicates: DuplicateMatch[];
  key: number;
  /** Der Text stammt aus einer Texterkennung (Foto oder PDF-Scan) und kann Lesefehler enthalten. */
  ocr: boolean;
  /** Nummer in der Liste, wenn der Text mehrere Rezepte enthielt (nach dem Speichern geht es dorthin zurück). */
  index?: number;
}

/** Mehrere Rezepte aus einem JSON-Text: jedes wird einzeln geprüft und gespeichert. */
interface RecipeList {
  drafts: RecipeDraft[];
  saved: number[];
}

interface Busy {
  title: string;
  text: string;
  fraction: number;
}

export function ImportPage() {
  const app = useApp();
  const [lang, setLang] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [list, setList] = useState<RecipeList | null>(null);
  const [kind, setKind] = useState<SourceKind>("text");
  const [ocr, setOcr] = useState(false);
  const [notes, setNotes] = useState<{ text: string; warn: boolean }[]>([]);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [crop, setCrop] = useState<Source | null>(null);
  const counter = useRef(0);
  const job = useRef<AbortController | null>(null);

  // Beim Verlassen der Seite ein laufendes Lesen beenden (die Texterkennung belegt viel Speicher)
  useEffect(() => () => job.current?.abort(), []);

  /** Erkannten Text unter den vorhandenen setzen (so lassen sich mehrere Seiten nacheinander einlesen). */
  const addText = (raw: string, k: SourceKind, scanned: boolean) => {
    const t = cleanScanText(raw);
    if (!t) return;
    setText((old) => (old.trim() ? `${old.replace(/\s+$/, "")}\n\n${t}` : t));
    setKind(k);
    setOcr((o) => o || scanned);
  };

  /** Ein Lesen mit Fortschritt und Abbrechen ausführen; Abbruch durch den Nutzer ist kein Fehler. */
  const reading = async (title: string, fn: (signal: AbortSignal, progress: (text: string, fraction: number) => void) => Promise<void>) => {
    const ctrl = new AbortController();
    job.current = ctrl;
    setBusy({ title, text: "Bitte warten …", fraction: 0 });
    try {
      await fn(ctrl.signal, (t, f) => setBusy({ title, text: t, fraction: f }));
    } catch (e) {
      if (!isAbort(e)) {
        console.warn("Lesen fehlgeschlagen", e);
        setNotes([{ text: "Das Lesen hat nicht funktioniert. Bitte ein anderes Foto oder den Text einfügen.", warn: true }]);
      }
    } finally {
      if (job.current === ctrl) job.current = null;
      setBusy(null);
    }
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setNotes([]);
    try {
      setCrop(await loadBitmap(file));
    } catch (e) {
      console.warn("Bild laden fehlgeschlagen", e);
      setNotes([{ text: "Das Bild konnte nicht geöffnet werden.", warn: true }]);
    }
  };

  const readPhoto = async (src: Source, r: CropResult) => {
    await reading("Foto wird gelesen …", async (signal, progress) => {
      const res = await readImage(src, { k: r.k, crop: r.crop, signal, onProgress: progress });
      const found = cleanScanText(res.text);
      let n: { text: string; warn: boolean };
      if (!ocrUsable(res)) {
        // Handschrift und sehr unscharfe Fotos ergeben Zeichensalat: nicht ins Textfeld schreiben
        setNotes([
          {
            text: `Auf dem Foto konnte kein Text erkannt werden (Sicherheit nur ${Math.round(res.conf)} %). Das sieht nach Handschrift aus oder das Foto ist sehr unscharf: Die Texterkennung im Gerät liest nur Gedrucktes. Das Rezept lässt sich abtippen oder von einer KI abschreiben und dann hier einfügen.`,
            warn: true,
          },
        ]);
        return;
      }
      if (found.length < 20) n = { text: "Es konnte kaum Text erkannt werden. Ein schärferes, gerades Foto bei gutem Licht hilft.", warn: true };
      else if (res.sharp < 25) n = { text: "Das Foto wirkt unscharf – bitte den erkannten Text besonders genau prüfen.", warn: true };
      else if (res.conf < 60) n = { text: "Die Schrift war schwer zu lesen – bitte den erkannten Text besonders genau prüfen.", warn: true };
      else n = { text: "Text aus dem Foto erkannt. Bitte unten prüfen und Lesefehler korrigieren (Zahlen, Mengen, Einheiten).", warn: false };
      addText(found, "photo", true);
      setNotes([n]);
    });
    (src as { close?: () => void }).close?.();
  };

  const pickPdf = async (file: File | undefined) => {
    if (!file) return;
    setNotes([]);
    await reading("PDF wird gelesen …", async (signal, progress) => {
      const res = await readPdf(file, { signal, onProgress: progress });
      const n = res.notes.map((text) => ({ text, warn: true }));
      if (res.skipped.length && res.text.trim()) {
        n.push({ text: `${pagesLabel(res.skipped)} ${res.skipped.length === 1 ? "enthält" : "enthielten"} nur Bilder ohne lesbaren Text und ${res.skipped.length === 1 ? "wurde" : "wurden"} übersprungen.`, warn: false });
      }
      if (res.text.trim()) {
        addText(res.text, "pdf", res.how === "ocr");
        const all = res.pages > 1 ? `Alle ${res.pages} Seiten gelesen. ` : "";
        const info =
          res.how !== "ocr"
            ? `${all}Text aus dem PDF übernommen. Bitte unten prüfen.`
            : res.ocrPages === res.pages
              ? `${all}Scan erkannt, Text per Texterkennung gelesen. Bitte unten prüfen und Lesefehler korrigieren.`
              : `${all}${res.ocrPages} von ${res.pages} Seiten waren Bilder und wurden per Texterkennung gelesen. Bitte unten prüfen und Lesefehler korrigieren.`;
        n.unshift({ text: info, warn: false });
      }
      setNotes(n);
    });
  };

  const run = () => {
    setError(null);
    if (text.trim().length < 10) {
      setError("Bitte einen Rezepttext einfügen.");
      return;
    }
    try {
      // JSON (schema.org/Recipe, z. B. von einer KI): ein Rezept geht gleich in die Prüfung, mehrere in eine Liste
      const json = parseRecipeJson(text, lang ? { language: lang } : {});
      if (json) {
        if (!json.ok) {
          setError(json.message);
          return;
        }
        if (json.drafts.length === 1 && json.drafts[0]) {
          setStage({ draft: json.drafts[0], duplicates: duplicatesOf(json.drafts[0]), key: ++counter.current, ocr: false });
        } else setList({ drafts: json.drafts, saved: [] });
        return;
      }
      const draft = parseRecipeText(text, { sourceKind: kind, ...(lang ? { language: lang } : {}) });
      setStage({ draft, duplicates: duplicatesOf(draft), key: ++counter.current, ocr });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Duplikate werden gegen die Sammlung auf diesem Gerät geprüft. */
  const duplicatesOf = (draft: RecipeDraft): DuplicateMatch[] =>
    findDuplicates({ title: draft.title, ingredients: draft.ingredients, source: draft.source }, app.recipes);

  const copyPrompt = async () => {
    if (await copyText(AI_IMPORT_PROMPT)) toast("Anweisung kopiert. Jetzt in die KI einfügen.", "ok");
    else toast("Kopieren ging nicht. Unter „Anweisung ansehen“ den Text markieren und kopieren.", "error");
  };

  if (stage) {
    const recipe = draftToRecipe(stage.draft, app.categories);
    const inList = stage.index !== undefined && list !== null;
    return (
      <div className="page">
        <Header
          title="Import prüfen"
          back={() => setStage(null)}
          sub={inList ? `Rezept ${(stage.index ?? 0) + 1} von ${list.drafts.length}: Bitte alles kontrollieren – erst dann wird gespeichert.` : "Bitte alles kontrollieren und bei Bedarf korrigieren – erst dann wird gespeichert."}
        />
        <ImportNotes stage={stage} />
        <RecipeForm
          key={stage.key}
          initial={recipe}
          isNew
          draftKey="import"
          onSaved={(r) => {
            toast("Rezept gespeichert.", "ok");
            if (inList && stage.index !== undefined) {
              // zurück zur Liste, das gespeicherte Rezept ist dort abgehakt
              const idx = stage.index;
              setList((l) => (l ? { ...l, saved: [...l.saved, idx] } : l));
              setStage(null);
            } else navigate(`/rezept/${encodeURIComponent(r._id)}`, { replace: true });
          }}
          onCancel={() => setStage(null)}
        />
      </div>
    );
  }

  if (list) {
    return (
      <div className="page">
        <Header title="Mehrere Rezepte gefunden" back={() => setList(null)} sub={`${list.drafts.length} Rezepte im Text. Jedes wird einzeln geprüft und gespeichert.`} />
        <ul className="plain-list" data-testid="import-list">
          {list.drafts.map((d, i) => {
            const saved = list.saved.includes(i);
            const dup = saved ? [] : duplicatesOf(d);
            return (
              <li key={i} className="imp-item" data-testid={`import-item-${i}`}>
                <div className="imp-main">
                  <strong>{d.title || "(ohne Namen)"}</strong>
                  <span className="muted small">
                    {d.ingredients.length} Zutaten · {d.steps.length} Schritte{d.servings ? ` · ${d.servings} Portionen` : ""}
                  </span>
                  {dup.length > 0 && <span className="small" data-testid={`import-dup-${i}`}>Mögliches Duplikat: {dup[0]?.title}</span>}
                </div>
                {saved ? (
                  <span className="muted small" data-testid={`import-saved-${i}`}><Icon name="check" size={18} /> gespeichert</span>
                ) : (
                  <button className="btn" data-testid={`import-open-${i}`} onClick={() => setStage({ draft: d, duplicates: dup, key: ++counter.current, ocr: false, index: i })}>Prüfen</button>
                )}
              </li>
            );
          })}
        </ul>
        <div className="row between">
          <button className="btn" onClick={() => setList(null)}>Zurück zum Text</button>
          <button className="btn primary" data-testid="import-done" onClick={() => navigate("/")}>Fertig</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <Header title="Rezept hinzufügen" sub="Von Hand schreiben oder aus Foto, PDF oder Text übernehmen – bei Importen kontrollierst du das Ergebnis vor dem Speichern." />
      {busy && <BusyDialog title={busy.title} text={busy.text} fraction={busy.fraction} onCancel={() => job.current?.abort()} />}
      {crop && (
        <CropSheet
          src={crop}
          onDone={(r) => {
            const src = crop;
            setCrop(null);
            if (r) void readPhoto(src, r);
            else (src as { close?: () => void }).close?.();
          }}
        />
      )}
      <section className="card">
        <a className="btn primary add-manual" href={href("neu")} data-testid="add-manual"><Icon name="edit" size={20} /> Von Hand schreiben</a>
        <div className="import-pick">
          <label className="btn file-btn" data-testid="import-photo"><Icon name="camera" size={20} /> Foto einlesen
            <input type="file" accept="image/*" hidden data-testid="import-photo-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pickPhoto(f); }} />
          </label>
          <label className="btn file-btn" data-testid="import-pdf"><Icon name="file" size={20} /> PDF einlesen
            <input type="file" accept="application/pdf,.pdf" hidden data-testid="import-pdf-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pickPdf(f); }} />
          </label>
        </div>
        {notes.length > 0 && (
          <div className={`banner ${notes.some((n) => n.warn) ? "warn" : "info"}`} role="status" data-testid="import-notes">
            <ul>{notes.map((n, i) => <li key={i}>{n.text}</li>)}</ul>
          </div>
        )}
        <label className="label" htmlFor="imp-text">Rezepttext</label>
        <textarea
          id="imp-text"
          rows={10}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value.trim()) { setKind("text"); setOcr(false); }
          }}
          placeholder={"Käsekuchen\nFür 8 Portionen\n\nZutaten:\n500 g Quark\n3 Eier\n\nZubereitung:\n1. Alles verrühren …"}
        />
        <p className="muted small">Text einfügen oder ein Foto bzw. PDF einlesen: Das Foto kannst du vorher zuschneiden. Mehrere Seiten gehen nacheinander, der Text wird unten angehängt. Rezept von einer Webseite: Titel, Zutaten und Zubereitung markieren, kopieren und hier einfügen.</p>
        <p className="muted small">Alles läuft auf deinem Gerät, nichts wird hochgeladen. Das erste Foto dauert einige Sekunden, die Texterkennung ist deutsch und liest gedruckte Schrift gut, Handschrift kaum.</p>
        <div className="field">
          <label htmlFor="imp-lang">Sprache des Rezepts</label>
          <select id="imp-lang" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">automatisch erkennen</option>
            {LANGS.filter((l) => l.code !== "und").map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </div>
        <button className="btn primary" onClick={run} data-testid="import-run">Text auswerten</button>
        {error && <p className="error-text" role="alert">{error}</p>}
      </section>
      <section className="card ai-card" data-testid="ai-card">
        <h2><Icon name="wand" size={20} /> Mit einer KI importieren</h2>
        <p className="muted small">Eine KI mit Webzugriff kann ein Rezept von einem Link lesen (oder aus einem Foto, auch Handschrift, oder PDF) und im passenden Format liefern. Auch mehrere Rezepte auf einmal.</p>
        <ol className="small">
          <li>Anweisung kopieren.</li>
          <li>In die KI einfügen und den Link, das Foto oder das PDF dazugeben.</li>
          <li>Die Antwort der KI kopieren, oben bei „Rezepttext“ einfügen und „Text auswerten“ tippen.</li>
        </ol>
        <button className="btn" onClick={() => void copyPrompt()} data-testid="ai-copy"><Icon name="copy" size={20} /> Anweisung für die KI kopieren</button>
        <details data-testid="ai-details">
          <summary>Anweisung ansehen</summary>
          <textarea readOnly rows={12} value={AI_IMPORT_PROMPT} aria-label="Anweisung für die KI" onFocus={(e) => e.currentTarget.select()} />
        </details>
        <p className="muted small">Pinch sendet nichts an die KI: Du gibst ihr den Link oder das Foto selbst. Eine KI kann Mengen oder Schritte verändern, vergleiche das Ergebnis in der Vorschau mit der Quelle.</p>
      </section>
    </div>
  );
}

function ImportNotes({ stage }: { stage: Stage }) {
  const { draft, duplicates } = stage;
  const pct = Math.round(draft.confidence * 100);
  return (
    <>
      {stage.ocr && (
        <div className="banner warn" role="status" data-testid="ocr-hint">
          Der Text stammt aus einer Texterkennung und kann Lesefehler enthalten. Prüfe besonders Mengen, Einheiten, Zahlen und Zeiten.
        </div>
      )}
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
    </>
  );
}
