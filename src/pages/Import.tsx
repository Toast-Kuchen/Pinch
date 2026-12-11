import { useRef, useState } from "react";
import { findDuplicates, parseRecipeText, type DuplicateMatch, type RecipeDraft } from "@rezept/shared";
import { useApp } from "../db/store.js";
import { Header, toast } from "../components/index.js";
import { draftToRecipe } from "../lib/draft.js";
import { LANGS } from "../lib/format.js";
import { href, navigate } from "../lib/router.js";
import { RecipeForm } from "./RecipeForm.js";

interface Stage {
  draft: RecipeDraft;
  duplicates: DuplicateMatch[];
  key: number;
}

export function ImportPage() {
  const app = useApp();
  const [lang, setLang] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const counter = useRef(0);

  const run = () => {
    setError(null);
    if (text.trim().length < 10) {
      setError("Bitte einen Rezepttext einfügen.");
      return;
    }
    try {
      const draft = parseRecipeText(text, { sourceKind: "text", ...(lang ? { language: lang } : {}) });
      // Duplikate werden gegen die Sammlung auf diesem Gerät geprüft
      const duplicates = findDuplicates({ title: draft.title, ingredients: draft.ingredients, source: draft.source }, app.recipes);
      setStage({ draft, duplicates, key: ++counter.current });
    } catch (e) {
      setError((e as Error).message);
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
          onSaved={(r) => { toast("Rezept gespeichert.", "ok"); navigate(`/rezept/${encodeURIComponent(r._id)}`, { replace: true }); }}
          onCancel={() => setStage(null)}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <Header title="Rezept importieren" sub="Aus eingefügtem Text – du kontrollierst das Ergebnis vor dem Speichern." />
      <section className="card">
        <label className="label" htmlFor="imp-text">Rezepttext einfügen</label>
        <textarea id="imp-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Käsekuchen\nFür 8 Portionen\n\nZutaten:\n500 g Quark\n3 Eier\n\nZubereitung:\n1. Alles verrühren …"} />
        <p className="muted small">Rezept von einer Webseite: Seite im Browser öffnen, Titel, Zutaten und Zubereitung markieren, kopieren und hier einfügen. Die Auswertung läuft komplett auf deinem Gerät – auch offline.</p>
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
      <p className="muted small">Lieber von Hand? <a href={href("neu")}>Neues Rezept anlegen</a></p>
    </div>
  );
}

function ImportNotes({ stage }: { stage: Stage }) {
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
    </>
  );
}
