import { useState } from "react";
import { translatableGroups, type RecipeDoc, type TranslationDoc } from "@rezept/shared";
import { actions } from "../db/actions.js";
import { Sheet, confirmDialog, toast } from "../components/index.js";

export function TranslationEditor({ recipe, translation, onClose }: { recipe: RecipeDoc; translation: TranslationDoc; onClose: () => void }) {
  const [t, setT] = useState<TranslationDoc>(structuredClone(translation));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(t) !== JSON.stringify(translation);
  const groupNames = translatableGroups(recipe);

  const save = async () => {
    setBusy(true);
    try {
      await actions.saveTranslation({ ...t, auto: dirty ? false : t.auto });
      toast("Übersetzung gespeichert.", "ok");
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    if (dirty && !(await confirmDialog("Änderungen an der Übersetzung verwerfen?", { confirmLabel: "Verwerfen", danger: true }))) return;
    onClose();
  };
  const remove = async () => {
    if (!(await confirmDialog("Die deutsche Übersetzung löschen? Das Original bleibt erhalten.", { confirmLabel: "Löschen", danger: true }))) return;
    await actions.deleteTranslation(translation);
    toast("Übersetzung gelöscht.", "ok");
    onClose();
  };

  return (
    <Sheet title="Übersetzung bearbeiten" onClose={() => void close()} wide>
      {t.auto && <p className="warn-text small">Maschinell übersetzt – bitte prüfen. Beim Speichern mit Änderungen gilt sie als von dir bearbeitet.</p>}
      <div className="field">
        <label htmlFor="tr-title">Titel</label>
        <input id="tr-title" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
        <small className="muted">Original: {recipe.title}</small>
      </div>
      <div className="field">
        <label htmlFor="tr-desc">Beschreibung</label>
        <textarea id="tr-desc" rows={7} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} />
        {recipe.description && <small className="muted pre">Original: {recipe.description}</small>}
      </div>
      {groupNames.length > 0 && (
        <>
          <h3>Abschnitte</h3>
          {groupNames.map((g, n) => (
            <div className="field" key={g}>
              <label htmlFor={`tr-g-${n}`}>{g}</label>
              <input
                id={`tr-g-${n}`}
                value={t.groups?.[g] ?? ""}
                placeholder={g}
                onChange={(e) => {
                  const groups = { ...(t.groups ?? {}) };
                  if (e.target.value) groups[g] = e.target.value;
                  else delete groups[g];
                  const { groups: _old, ...rest } = t;
                  void _old;
                  setT(Object.keys(groups).length ? { ...rest, groups } : rest);
                }}
              />
            </div>
          ))}
        </>
      )}
      <h3>Zutaten</h3>
      {recipe.ingredients.map((ing) => {
        const i = t.ingredients.findIndex((x) => x.id === ing.id);
        const cur = t.ingredients[i];
        return (
          <div className="field" key={ing.id}>
            <label htmlFor={`tr-i-${ing.id}`}>{ing.name}</label>
            <input
              id={`tr-i-${ing.id}`}
              value={cur?.name ?? ""}
              onChange={(e) => {
                const list = [...t.ingredients];
                if (i >= 0) list[i] = { ...list[i]!, name: e.target.value };
                else list.push({ id: ing.id, name: e.target.value });
                setT({ ...t, ingredients: list });
              }}
            />
          </div>
        );
      })}
      <h3>Zubereitung</h3>
      {recipe.steps.map((s, n) => {
        const i = t.steps.findIndex((x) => x.id === s.id);
        return (
          <div className="field" key={s.id}>
            <label htmlFor={`tr-s-${s.id}`}>Schritt {n + 1}</label>
            <textarea
              id={`tr-s-${s.id}`}
              rows={3}
              value={t.steps[i]?.text ?? ""}
              onChange={(e) => {
                const list = [...t.steps];
                if (i >= 0) list[i] = { ...list[i]!, text: e.target.value };
                else list.push({ id: s.id, text: e.target.value });
                setT({ ...t, steps: list });
              }}
            />
            <small className="muted pre">Original: {s.text}</small>
          </div>
        );
      })}
      <div className="field">
        <label htmlFor="tr-notes">Notizen</label>
        <textarea id="tr-notes" rows={2} value={t.notes} onChange={(e) => setT({ ...t, notes: e.target.value })} />
      </div>
      <div className="row between">
        <button className="btn danger-outline" onClick={() => void remove()}>Übersetzung löschen</button>
        <div className="row">
          <button className="btn" onClick={() => void close()}>Abbrechen</button>
          <button className="btn primary" disabled={busy} onClick={() => void save()}>Speichern</button>
        </div>
      </div>
    </Sheet>
  );
}
