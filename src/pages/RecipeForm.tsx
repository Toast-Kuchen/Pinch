import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  KNOWN_TAGS, MAX_TAG_LENGTH, UNITS, addTagsFromText, applyTagEdits, emptyRecipe, formatAmount, newItemId, parseIngredientLine,
  parseQuantityPrefix, removeTagEdit, removedTags, splitSteps, suggestedTags,
  type ImageSource, type Ingredient, type RecipeDoc, type Step, type TagEdits,
} from "@rezept/shared";
import { actions } from "../db/actions.js";
import { ConflictError, type PreparedImage } from "../db/ops.js";
import { clearEditorDraft, getDeviceInfo, loadEditorDraft, saveEditorDraft, useApp } from "../db/store.js";
import { Chip, Icon, IconButton, Img, Sheet, confirmDialog, toast } from "../components/index.js";
import { LANGS } from "../lib/format.js";
import { offerImageFor } from "../lib/imagePrompt.js";
import { prepareImage } from "../lib/images.js";
import { ImageAddButtons } from "./ImagePicker.js";

export interface GalleryItem {
  key: string;
  id?: string;
  prepared?: PreparedImage;
  source?: ImageSource;
  preview?: string;
}

export interface RecipeFormProps {
  initial: RecipeDoc;
  isNew: boolean;
  /** Schlüssel für den automatisch gesicherten Entwurf */
  draftKey: string;
  initialImages?: { prepared: PreparedImage; source: ImageSource }[];
  banner?: ReactNode;
  onSaved: (r: RecipeDoc) => void;
  onCancel: () => void;
}

const amountText = (i: Pick<Ingredient, "amount" | "amountMax">): string =>
  i.amount === null ? "" : i.amountMax != null && i.amountMax !== i.amount ? `${formatAmount(i.amount)}–${formatAmount(i.amountMax)}` : formatAmount(i.amount);

/** Hat die Zeile (Zutat oder Schritt) einen Hinweis oder Abschnitt? Solche Zeilen starten mit offenem Zusatzfeld. */
type Extras = { id: string; note?: string; group?: string };
const hasExtra = (i: Pick<Extras, "note" | "group">): boolean => !!(i.note || i.group);
const withExtras = (open: Set<string>, list: Extras[]): Set<string> => {
  const x = new Set(open);
  for (const i of list) if (hasExtra(i)) x.add(i.id);
  return x;
};

const strip = (r: RecipeDoc) => JSON.stringify({ ...r, _rev: undefined, updatedAt: undefined, updatedBy: undefined, updatedByName: undefined });
const numOrNull = (s: string): number | null => {
  const n = Number(s.replace(",", "."));
  return s.trim() === "" || !Number.isFinite(n) || n < 0 ? null : n;
};

export function RecipeForm(props: RecipeFormProps) {
  const { initial, isNew } = props;
  const app = useApp();
  const [r, setR] = useState<RecipeDoc>(() => structuredClone(initial));
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(initial.ingredients.map((i) => [i.id, amountText(i)])));
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [gallery, setGallery] = useState<GalleryItem[]>(() => [
    ...initial.imageIds.map((id) => ({ key: id, id })),
    ...(props.initialImages ?? []).map((p, i) => ({ key: `new-${i}`, prepared: p.prepared, source: p.source, preview: URL.createObjectURL(p.prepared.thumb) })),
  ]);
  const [cover, setCover] = useState<string | null>(initial.coverImageId ?? initial.imageIds[0] ?? null);
  const [bulkIng, setBulkIng] = useState("");
  const [bulkSteps, setBulkSteps] = useState("");
  const [showBulk, setShowBulk] = useState<"ing" | "steps" | null>(null);
  // Zeilen mit offenem Feld für Hinweis und Abschnitt. Eine Zeile bleibt offen, auch wenn man den Text darin ganz löscht
  // (früher hing das Feld am Inhalt und verschwand mit dem letzten Zeichen).
  const [more, setMore] = useState<Set<string>>(() => withExtras(new Set(), initial.ingredients));
  const [stepMore, setStepMore] = useState<Set<string>>(() => withExtras(new Set(), initial.steps));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [offerRestore, setOfferRestore] = useState<{ savedAt: string; recipe: RecipeDoc } | null>(null);
  const [conflictDlg, setConflictDlg] = useState(false);
  const [tagText, setTagText] = useState("");
  const initialJson = useRef(strip(initial));
  const initialKeys = useRef(gallery.map((g) => g.key).join("|"));
  const previews = useRef<string[]>([]);

  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    gallery.forEach((g) => g.preview && !previews.current.includes(g.preview) && previews.current.push(g.preview));
  }, [gallery]);

  const dirty = useMemo(
    () => strip(r) !== initialJson.current || edited.size > 0 || tagText.trim() !== "" || gallery.map((g) => g.key).join("|") !== initialKeys.current || cover !== (initial.coverImageId ?? initial.imageIds[0] ?? null),
    [r, edited, tagText, gallery, cover, initial],
  );

  // Entwurf wiederherstellen (z. B. nach App-Neustart durch iOS)
  useEffect(() => {
    let alive = true;
    void loadEditorDraft(props.draftKey).then((d) => {
      if (alive && d && strip(d.recipe) !== initialJson.current) setOfferRestore({ savedAt: d.savedAt, recipe: d.recipe });
    });
    return () => { alive = false; };
  }, [props.draftKey]);

  // Entwurf automatisch sichern
  useEffect(() => {
    if (!dirty || offerRestore) return;
    const t = setTimeout(() => void saveEditorDraft({ recipeId: props.draftKey, savedAt: new Date().toISOString(), recipe: r }).catch(() => undefined), 1000);
    return () => clearTimeout(t);
  }, [r, dirty, props.draftKey, offerRestore]);

  const set = <K extends keyof RecipeDoc>(k: K, v: RecipeDoc[K]) => setR((x) => ({ ...x, [k]: v }));
  /** Eingriffe in die Schlagworte ins Rezept schreiben; leere Listen fehlen ganz (unberührte Rezepte bleiben unverändert). */
  const withTagEdits = (x: RecipeDoc, next: TagEdits): RecipeDoc => {
    const y = { ...x };
    delete y.extraTags;
    delete y.hiddenTags;
    if (next.extraTags?.length) y.extraTags = next.extraTags;
    if (next.hiddenTags?.length) y.hiddenTags = next.hiddenTags;
    return y;
  };
  const knownTags = useMemo(() => [...new Set([...KNOWN_TAGS, ...app.index.flatMap((e) => e.tags)])], [app.index]);
  const editTags = (fn: (cur: TagEdits, suggested: string[]) => TagEdits) =>
    setR((x) => withTagEdits(x, fn(x, suggestedTags(x, app.categories))));
  const commitTagText = () => {
    if (!tagText.trim()) return setTagText("");
    editTags((cur, sug) => addTagsFromText(cur, sug, tagText, knownTags));
    setTagText("");
  };
  const setIng = (id: string, p: Partial<Ingredient>) => setR((x) => ({ ...x, ingredients: x.ingredients.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
  const setStep = (id: string, p: Partial<Step>) => setR((x) => ({ ...x, steps: x.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const move = <T,>(list: T[], i: number, d: -1 | 1): T[] => {
    const j = i + d;
    if (j < 0 || j >= list.length) return list;
    const c = [...list];
    [c[i], c[j]] = [c[j] as T, c[i] as T];
    return c;
  };

  const addIngredientRow = () => {
    const last = r.ingredients[r.ingredients.length - 1];
    const ing: Ingredient = { id: newItemId(), amount: null, unit: null, name: "", ...(last?.group ? { group: last.group } : {}) };
    setR((x) => ({ ...x, ingredients: [...x.ingredients, ing] }));
    setTexts((t) => ({ ...t, [ing.id]: "" }));
    setMore((m) => withExtras(m, [ing]));
  };
  const addStepRow = () => {
    const last = r.steps[r.steps.length - 1];
    const step: Step = { id: newItemId(), text: "", ...(last?.group ? { group: last.group } : {}) };
    setR((x) => ({ ...x, steps: [...x.steps, step] }));
    setStepMore((m) => withExtras(m, [step]));
  };

  const applyBulkIngredients = () => {
    const rows: Ingredient[] = [];
    const t: Record<string, string> = {};
    let group: string | undefined = r.ingredients[r.ingredients.length - 1]?.group;
    for (const raw of bulkIng.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const head = /^(.{2,60}):$/.exec(line);
      if (head && !/^\d/.test(line)) {
        group = head[1];
        continue;
      }
      const p = parseIngredientLine(line);
      if (!p.name) continue;
      const ing: Ingredient = { id: newItemId(), amount: p.amount, ...(p.amountMax != null ? { amountMax: p.amountMax } : {}), unit: p.unit, name: p.name, ...(p.note ? { note: p.note } : {}), ...(group ? { group } : {}) };
      rows.push(ing);
      t[ing.id] = amountText(ing);
    }
    if (!rows.length) return toast("Keine Zutaten erkannt.", "error");
    setR((x) => ({ ...x, ingredients: [...x.ingredients.filter((i) => i.name.trim() || i.amount !== null), ...rows] }));
    setTexts((o) => ({ ...o, ...t }));
    setMore((m) => withExtras(m, rows));
    setBulkIng("");
    setShowBulk(null);
    toast(`${rows.length} Zutaten hinzugefügt.`, "ok");
  };
  const applyBulkSteps = () => {
    const blocks = bulkSteps.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const list = blocks.length > 1 ? blocks.map((b) => b.replace(/\s*\n\s*/g, " ")) : splitSteps(bulkSteps.split("\n"));
    const rows = list.map((t) => t.trim()).filter(Boolean).map((text) => ({ id: newItemId(), text }));
    if (!rows.length) return toast("Keine Schritte erkannt.", "error");
    setR((x) => ({ ...x, steps: [...x.steps.filter((s) => s.text.trim()), ...rows] }));
    setBulkSteps("");
    setShowBulk(null);
    toast(`${rows.length} Schritte hinzugefügt.`, "ok");
  };

  // ---- Bilder ----
  const addImageBlob = async (blob: Blob, source: ImageSource) => {
    const prepared = await prepareImage(blob);
    const key = `new-${crypto.randomUUID()}`;
    setGallery((g) => [...g, { key, prepared, source, preview: URL.createObjectURL(prepared.thumb) }]);
    setCover((c) => c ?? key);
  };
  const removeGallery = (key: string) => {
    setGallery((g) => g.filter((x) => x.key !== key));
    setCover((c) => (c === key ? gallery.find((x) => x.key !== key)?.key ?? null : c));
  };

  // ---- Speichern ----
  const build = (): RecipeDoc | string => {
    const title = r.title.trim();
    if (!title) return "Bitte einen Titel eingeben.";
    const ingredients: Ingredient[] = [];
    for (const [n, ing] of r.ingredients.entries()) {
      const text = (texts[ing.id] ?? "").trim();
      const name = ing.name.trim();
      if (!name && !text && !ing.unit) continue;
      if (!name) return `Zutat ${n + 1}: Bitte einen Namen eingeben.`;
      let { amount, amountMax } = ing;
      if (edited.has(ing.id)) {
        if (!text) {
          amount = null;
          amountMax = null;
        } else {
          const p = parseQuantityPrefix(text);
          if (p.amount === null || p.rest) return `Zutat ${n + 1}: Die Menge „${text}“ ist nicht lesbar (z. B. 250, 1,5, 1/2 oder 2-3).`;
          amount = p.amount;
          amountMax = p.amountMax;
        }
      }
      const { amountMax: _drop, ...rest } = ing;
      void _drop;
      ingredients.push({ ...rest, name, amount, ...(amountMax != null ? { amountMax } : {}), ...(ing.note?.trim() ? { note: ing.note.trim() } : {}), ...(ing.group?.trim() ? { group: ing.group.trim() } : {}) });
      if (!ing.note?.trim()) delete (ingredients[ingredients.length - 1] as Partial<Ingredient>).note;
      if (!ing.group?.trim()) delete (ingredients[ingredients.length - 1] as Partial<Ingredient>).group;
    }
    const steps = r.steps.filter((s) => s.text.trim()).map((s) => ({ ...s, text: s.text.trim(), ...(s.group?.trim() ? { group: s.group.trim() } : {}) }));
    steps.forEach((s, i) => { if (!r.steps.find((x) => x.id === s.id)?.group?.trim()) delete (steps[i] as Partial<Step>).group; });
    // Ein noch nicht bestätigtes Schlagwort im Eingabefeld geht beim Speichern nicht verloren.
    const base: RecipeDoc = { ...r, title, ingredients, steps };
    return tagText.trim() ? withTagEdits(base, addTagsFromText(base, suggestedTags(base, app.categories), tagText, knownTags)) : base;
  };

  const save = async (opts: { asCopy?: boolean } = {}) => {
    setError(null);
    const built = build();
    if (typeof built === "string") return setError(built);
    setSaving(true);
    const added: string[] = [];
    try {
      let rec: RecipeDoc = built;
      if (opts.asCopy) {
        rec = { ...rec, _id: emptyRecipe(getDeviceInfo().id)._id, title: `${rec.title} (meine Änderungen)` };
        delete rec._rev;
      }
      const keyToId = new Map<string, string>();
      for (const g of gallery) {
        if (g.id) keyToId.set(g.key, g.id);
        else if (g.prepared) {
          const doc = await actions.addImage(rec._id, g.prepared, g.source ?? { kind: "upload" });
          added.push(doc._id);
          keyToId.set(g.key, doc._id);
        }
      }
      const imageIds = gallery.map((g) => keyToId.get(g.key)).filter((x): x is string => !!x);
      rec = { ...rec, imageIds: opts.asCopy ? imageIds.filter((id) => added.includes(id)) : imageIds, coverImageId: (cover && keyToId.get(cover)) || imageIds[0] || null };
      const saved = await actions.saveRecipe(rec);
      for (const old of initial.imageIds) if (!imageIds.includes(old) && !opts.asCopy) await actions.removeImage(old).catch(() => undefined);
      await clearEditorDraft();
      if (props.isNew && saved.imageIds.length === 0) offerImageFor(saved._id);
      props.onSaved(saved);
    } catch (e) {
      for (const id of added) await actions.removeImage(id).catch(() => undefined);
      if (e instanceof ConflictError) setConflictDlg(true);
      else setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (dirty && !(await confirmDialog("Deine Änderungen sind noch nicht gespeichert. Wirklich verwerfen?", { title: "Änderungen verwerfen?", confirmLabel: "Verwerfen", cancelLabel: "Weiter bearbeiten", danger: true }))) return;
    await clearEditorDraft();
    props.onCancel();
  };

  const restore = () => {
    if (!offerRestore) return;
    const d = offerRestore.recipe;
    setR(d);
    setTexts(Object.fromEntries(d.ingredients.map((i) => [i.id, amountText(i)])));
    setEdited(new Set());
    setMore((m) => withExtras(m, d.ingredients));
    setStepMore((m) => withExtras(m, d.steps));
    setOfferRestore(null);
  };

  const unitOptions = UNITS.map((u) => ({ key: u.key, label: u.label }));

  const suggested = suggestedTags(r, app.categories);
  const tags = applyTagEdits(suggested, r);
  const removed = removedTags(suggested, r);

  return (
    <>
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      {props.banner}
      {offerRestore && (
        <div className="banner info" role="status">
          <span>Nicht gespeicherte Änderungen vom {new Date(offerRestore.savedAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })} gefunden.</span>
          <button type="button" className="btn small-btn" onClick={restore}>Wiederherstellen</button>
          <button type="button" className="btn ghost small-btn" onClick={() => { setOfferRestore(null); void clearEditorDraft(); }}>Verwerfen</button>
        </div>
      )}

      <div className="field">
        <label htmlFor="f-title">Titel *</label>
        <input id="f-title" value={r.title} onChange={(e) => set("title", e.target.value)} autoComplete="off" enterKeyHint="next" />
      </div>
      <div className="field">
        <label htmlFor="f-desc">Beschreibung</label>
        <textarea id="f-desc" rows={7} value={r.description} onChange={(e) => set("description", e.target.value)} />
      </div>

      <div className="grid3">
        <div className="field">
          <label htmlFor="f-serv">Portionen</label>
          <input id="f-serv" inputMode="numeric" value={r.servings ?? ""} onChange={(e) => set("servings", numOrNull(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="f-lang">Sprache</label>
          <select id="f-lang" value={r.language} onChange={(e) => set("language", e.target.value)}>
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </div>
      </div>
      <div className="grid3">
        {([["prepMinutes", "Vorbereiten (Min.)"], ["cookMinutes", "Kochen/Backen (Min.)"], ["restMinutes", "Ruhen (Min.)"]] as const).map(([k, label]) => (
          <div className="field" key={k}>
            <label htmlFor={`f-${k}`}>{label}</label>
            <input id={`f-${k}`} inputMode="numeric" value={r.times[k] ?? ""} onChange={(e) => set("times", { ...r.times, [k]: numOrNull(e.target.value) })} />
          </div>
        ))}
      </div>

      <fieldset className="field tag-edit" data-testid="form-tags">
        <legend>Schlagworte</legend>
        {tags.length > 0 ? (
          <div className="chips">
            {tags.map((t) => (
              <Chip key={t} testId={`form-tag-${t}`} onRemove={() => editTags((cur, sug) => removeTagEdit(cur, sug, t))}>{t}</Chip>
            ))}
          </div>
        ) : (
          <p className="muted small">Noch keine: Sobald Titel, Zutaten und Schritte da sind, schlägt Pinch welche vor.</p>
        )}
        <div className="tag-add">
          <input
            id="f-tag-new"
            list="f-tag-known"
            value={tagText}
            maxLength={MAX_TAG_LENGTH * 4}
            placeholder="Schlagwort hinzufügen"
            aria-label="Schlagwort hinzufügen"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setTagText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commitTagText(); } }}
            onBlur={commitTagText}
            data-testid="form-tag-input"
          />
          <button type="button" className="btn small-btn" onClick={commitTagText} data-testid="form-tag-add">Hinzufügen</button>
          <datalist id="f-tag-known">{knownTags.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        {removed.length > 0 && (
          <>
            <p className="muted small">Entfernt (antippen zum Zurückholen):</p>
            <div className="chips">
              {removed.map((t) => (
                <Chip key={t} testId={`form-tag-restore-${t}`} onClick={() => editTags((cur, sug) => addTagsFromText(cur, sug, t, knownTags))}>+ {t}</Chip>
              ))}
            </div>
          </>
        )}
        <p className="muted small">
          Pinch schlägt sie aus Titel, Zutaten, Schritten und Zeiten vor und passt sie an, wenn du das Rezept änderst. Was du entfernst oder ergänzt, bleibt so. „vegan“ und „vegetarisch“ beruhen nur auf erkennbaren Zutatennamen (Fleisch, Fisch, Ei, Milchprodukte, Honig, Gelatine); versteckte tierische Zutaten in Fertigprodukten erkennt Pinch nicht.
        </p>
      </fieldset>

      <section aria-labelledby="f-ing-h">
        <div className="row between">
          <h2 id="f-ing-h">Zutaten</h2>
          <button type="button" className="btn ghost small-btn" onClick={() => setShowBulk(showBulk === "ing" ? null : "ing")}>Liste einfügen</button>
        </div>
        {showBulk === "ing" && (
          <div className="card">
            <label className="label" htmlFor="bulk-ing">Eine Zutat pro Zeile, z. B. „250 g Mehl“. Zeilen mit „:“ am Ende (z. B. „Für den Teig:“) werden Abschnittsüberschriften.</label>
            <textarea id="bulk-ing" rows={6} value={bulkIng} onChange={(e) => setBulkIng(e.target.value)} />
            <div className="row end"><button type="button" className="btn primary" onClick={applyBulkIngredients}>Zutaten übernehmen</button></div>
          </div>
        )}
        {r.ingredients.map((ing, n) => (
          <div className="ing-row" key={ing.id} role="group" aria-label={`Zutatenzeile ${n + 1}`}>
            <input className="in-amount" aria-label={`Menge ${n + 1}`} inputMode="decimal" placeholder="Menge" value={texts[ing.id] ?? ""}
              onChange={(e) => { setTexts((t) => ({ ...t, [ing.id]: e.target.value })); setEdited((s) => new Set(s).add(ing.id)); }} />
            <select className="in-unit" aria-label={`Einheit ${n + 1}`} value={ing.unit ?? ""} onChange={(e) => setIng(ing.id, { unit: e.target.value || null })}>
              <option value="">–</option>
              {ing.unit && !unitOptions.some((u) => u.key === ing.unit) && <option value={ing.unit}>{ing.unit}</option>}
              {unitOptions.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
            </select>
            <input className="in-name" aria-label={`Zutat ${n + 1}`} placeholder="Zutat" value={ing.name} onChange={(e) => setIng(ing.id, { name: e.target.value })} />
            <div className="row-tools">
              <IconButton icon="up" label="Nach oben" size={18} disabled={n === 0} onClick={() => set("ingredients", move(r.ingredients, n, -1))} />
              <IconButton icon="down" label="Nach unten" size={18} disabled={n === r.ingredients.length - 1} onClick={() => set("ingredients", move(r.ingredients, n, 1))} />
              <IconButton icon="more" label="Hinweis und Abschnitt" size={18} active={more.has(ing.id)} onClick={() => setMore((m) => { const x = new Set(m); if (x.has(ing.id)) x.delete(ing.id); else x.add(ing.id); return x; })} />
              <IconButton icon="trash" label={`Zutat ${n + 1} entfernen`} size={18} onClick={() => set("ingredients", r.ingredients.filter((x) => x.id !== ing.id))} />
            </div>
            {more.has(ing.id) && (
              <div className="ing-more">
                <input aria-label={`Hinweis ${n + 1}`} placeholder="Hinweis (z. B. gesiebt)" value={ing.note ?? ""} onChange={(e) => setIng(ing.id, { note: e.target.value })} />
                <input aria-label={`Abschnitt ${n + 1}`} placeholder="Abschnitt (z. B. Für den Teig)" value={ing.group ?? ""} onChange={(e) => setIng(ing.id, { group: e.target.value })} />
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn" onClick={addIngredientRow} data-testid="add-ingredient"><Icon name="plus" size={18} /> Zutat</button>
      </section>

      <section aria-labelledby="f-steps-h">
        <div className="row between">
          <h2 id="f-steps-h">Zubereitung</h2>
          <button type="button" className="btn ghost small-btn" onClick={() => setShowBulk(showBulk === "steps" ? null : "steps")}>Text einfügen</button>
        </div>
        {showBulk === "steps" && (
          <div className="card">
            <label className="label" htmlFor="bulk-steps">Absätze werden zu einzelnen Schritten.</label>
            <textarea id="bulk-steps" rows={6} value={bulkSteps} onChange={(e) => setBulkSteps(e.target.value)} />
            <div className="row end"><button type="button" className="btn primary" onClick={applyBulkSteps}>Schritte übernehmen</button></div>
          </div>
        )}
        {r.steps.map((s, n) => (
          <div className="step-row" key={s.id} role="group" aria-label={`Schrittzeile ${n + 1}`}>
            <span className="step-no" aria-hidden="true">{n + 1}</span>
            <textarea aria-label={`Schritt ${n + 1}`} rows={3} value={s.text} onChange={(e) => setStep(s.id, { text: e.target.value })} />
            <div className="row-tools">
              <IconButton icon="up" label="Nach oben" size={18} disabled={n === 0} onClick={() => set("steps", move(r.steps, n, -1))} />
              <IconButton icon="down" label="Nach unten" size={18} disabled={n === r.steps.length - 1} onClick={() => set("steps", move(r.steps, n, 1))} />
              <IconButton icon="more" label="Abschnitt" size={18} active={stepMore.has(s.id)} onClick={() => setStepMore((m) => { const x = new Set(m); if (x.has(s.id)) x.delete(s.id); else x.add(s.id); return x; })} />
              <IconButton icon="trash" label={`Schritt ${n + 1} entfernen`} size={18} onClick={() => set("steps", r.steps.filter((x) => x.id !== s.id))} />
            </div>
            {stepMore.has(s.id) && (
              <div className="step-more">
                <input aria-label={`Abschnitt Schritt ${n + 1}`} placeholder="Abschnitt (z. B. Für den Teig)" value={s.group ?? ""} onChange={(e) => setStep(s.id, { group: e.target.value })} />
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn" onClick={addStepRow} data-testid="add-step"><Icon name="plus" size={18} /> Schritt</button>
      </section>

      <section aria-labelledby="f-img-h">
        <h2 id="f-img-h">Bilder</h2>
        {gallery.length > 0 && (
          <ul className="edit-gallery">
            {gallery.map((g) => (
              <li key={g.key} className={cover === g.key ? "is-cover" : ""}>
                {g.id ? <Img id={g.id} rev={app.images.get(g.id)?._rev} className="gallery-img" /> : <img className="gallery-img" src={g.preview} alt="Neues Bild" />}
                <div className="row between">
                  <button type="button" className="btn ghost small-btn" onClick={() => setCover(g.key)} aria-pressed={cover === g.key}>{cover === g.key ? "★ Titelbild" : "Als Titelbild"}</button>
                  <IconButton icon="trash" label="Bild entfernen" size={18} onClick={() => removeGallery(g.key)} />
                </div>
                {g.source && g.source.kind !== "upload" && g.source.kind !== "camera" && g.source.kind !== "scan" && <div className="muted small clip">{[g.source.author, g.source.license].filter(Boolean).join(" · ") || "Quelle gespeichert"}</div>}
              </li>
            ))}
          </ul>
        )}
        <ImageAddButtons title={r.title} onAdd={addImageBlob} />
      </section>

      <div className="field">
        <label htmlFor="f-notes">Notizen</label>
        <textarea id="f-notes" rows={3} value={r.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>

      <details className="field" open={!!(r.source.url || r.source.title || r.source.author)}>
        <summary>Quelle</summary>
        <label htmlFor="f-surl">Adresse (URL)</label>
        <input id="f-surl" inputMode="url" autoCapitalize="none" value={r.source.url ?? ""} onChange={(e) => set("source", { ...r.source, url: e.target.value })} />
        <label htmlFor="f-stitle">Titel der Quelle</label>
        <input id="f-stitle" value={r.source.title ?? ""} onChange={(e) => set("source", { ...r.source, title: e.target.value })} />
        <label htmlFor="f-sauthor">Autor / Buch</label>
        <input id="f-sauthor" value={r.source.author ?? ""} onChange={(e) => set("source", { ...r.source, author: e.target.value })} />
      </details>

      {error && <p className="error-text" role="alert" data-testid="form-error">{error}</p>}
      <div className="savebar">
        <button type="button" className="btn" onClick={() => void cancel()}>Abbrechen</button>
        <button type="submit" className="btn primary" disabled={saving} data-testid="save">{saving ? "Speichere …" : isNew ? "Rezept speichern" : "Änderungen speichern"}</button>
      </div>
    </form>

      {conflictDlg && (
        <Sheet title="Rezept wurde inzwischen geändert" onClose={() => setConflictDlg(false)}>
          <p>Dieses Rezept wurde in der Zwischenzeit geändert – zum Beispiel in einem anderen Fenster oder durch das Einlesen einer Sicherung. Damit nichts überschrieben wird, hast du drei Möglichkeiten:</p>
          <div className="col">
            <button type="button" className="btn primary" onClick={() => { setConflictDlg(false); void save({ asCopy: true }); }}>Meine Fassung als neues Rezept speichern</button>
            <button type="button" className="btn" onClick={() => { void clearEditorDraft(); props.onCancel(); }}>Meine Änderungen verwerfen und die aktuelle Fassung laden</button>
            <button type="button" className="btn ghost" onClick={() => setConflictDlg(false)}>Weiter bearbeiten</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
