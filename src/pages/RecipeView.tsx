import { useEffect, useMemo, useState } from "react";
import {
  draftsFromIngredients, scaleIngredients, translatableTexts, translationOutdated, translationParts, formatAmount,
  type RecipeDoc, type TranslationDoc,
} from "@rezept/shared";
import { actions } from "../db/actions.js";
import { categoryName, useApp } from "../db/store.js";
import { Chip, Empty, Header, Icon, IconButton, Img, Sheet, Spinner, Stepper, confirmDialog, toast } from "../components/index.js";
import { ApiError, api, type Capabilities } from "../lib/api.js";
import { fmtDateTime, fmtMinutes, langName } from "../lib/format.js";
import { imageUrl } from "../lib/images.js";
import { recipeAsText } from "../lib/recipeText.js";
import { href, navigate } from "../lib/router.js";
import { TranslationEditor } from "./TranslationEditor.js";

let capsCache: Promise<Capabilities | null> | null = null;
function getCaps(): Promise<Capabilities | null> {
  capsCache ??= api.capabilities().catch(() => {
    capsCache = null;
    return null;
  });
  return capsCache;
}

function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
      } catch {
        /* nicht erlaubt (z. B. Energiesparmodus) */
      }
    };
    void acquire();
    const vis = () => {
      if (document.visibilityState === "visible" && !cancelled) void acquire();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", vis);
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}

export function RecipeView({ id }: { id: string }) {
  const app = useApp();
  const recipe = app.recipes.find((r) => r._id === id);
  const translations = useMemo(() => app.translations.filter((t) => t.recipeId === id), [app.translations, id]);
  const german = translations.find((t) => t.lang === "de") ?? null;

  const [servings, setServings] = useState<number | null>(null);
  const [view, setView] = useState<"orig" | "de">("orig");
  const [viewInit, setViewInit] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<Set<string>>(new Set());
  const [awake, setAwake] = useState(false);
  const [menu, setMenu] = useState(false);
  const [shopSheet, setShopSheet] = useState(false);
  const [trSheet, setTrSheet] = useState<"create" | "edit" | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  useWakeLock(awake);

  // Portionen und Ansicht beim Öffnen eines Rezepts zurücksetzen
  useEffect(() => {
    if (!recipe || viewInit === id) return;
    setServings(recipe.servings);
    setView(recipe.language !== "de" && german ? "de" : "orig");
    setViewInit(id);
    setDoneSteps(new Set());
  }, [recipe, id, german, viewInit]);

  if (!recipe) {
    return (
      <div className="page">
        <Header title="Rezept" back={href()} />
        <Empty icon="search" title={app.ready ? "Rezept nicht gefunden" : "Lade …"}>
          <p className="muted">Es wurde gelöscht oder noch nicht auf dieses Gerät synchronisiert.</p>
          <a className="btn" href={href()}>Zur Übersicht</a>
        </Empty>
      </div>
    );
  }

  const tr: TranslationDoc | null = view === "de" ? german : null;
  const target = servings ?? recipe.servings;
  const scaled = scaleIngredients(recipe.ingredients, recipe.servings, target);
  const changed = recipe.servings !== null && target !== recipe.servings;
  const imageIds = [...new Set([...(recipe.coverImageId ? [recipe.coverImageId] : []), ...recipe.imageIds])];
  const outdated = german ? translationOutdated(recipe, german) : false;
  const totalTimes = [
    ["Vorbereitung", recipe.times.prepMinutes],
    ["Kochen/Backen", recipe.times.cookMinutes],
    ["Ruhen", recipe.times.restMinutes],
  ] as const;

  const share = async () => {
    const text = recipeAsText(recipe, target, tr);
    try {
      if (navigator.share) await navigator.share({ title: recipe.title, text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Rezept in die Zwischenablage kopiert.", "ok");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("Teilen nicht möglich.", "error");
    }
  };

  const remove = async () => {
    const ok = await confirmDialog(`„${recipe.title}“ wird auf diesem Gerät und – nach der Synchronisation – auch auf allen anderen Geräten gelöscht.\n\nDas lässt sich nur über eine Sicherung zurückholen.`, {
      title: "Rezept löschen?", confirmLabel: "Löschen", danger: true,
    });
    if (!ok) return;
    try {
      await actions.deleteRecipe(recipe);
      toast("Rezept gelöscht.", "ok");
      navigate("/");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const duplicate = async () => {
    const copy: RecipeDoc = { ...structuredClone(recipe), imageIds: [], coverImageId: null, favorite: false, title: `${recipe.title} (Kopie)` };
    delete copy._rev;
    copy._id = `recipe:${crypto.randomUUID()}`;
    try {
      const saved = await actions.saveRecipe(copy);
      toast("Kopie angelegt (ohne Bilder).", "ok");
      navigate(`/rezept/${encodeURIComponent(saved._id)}/bearbeiten`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  let lastGroup: string | undefined;

  return (
    <article className="page recipe-view">
      <Header
        title={tr?.title || recipe.title}
        back={href()}
        actions={
          <>
            <IconButton icon="heart" active={recipe.favorite} label={recipe.favorite ? "Favorit entfernen" : "Als Favorit markieren"} onClick={() => void actions.toggleFavorite(recipe._id)} />
            <a className="icon-btn" href={href("rezept", recipe._id, "bearbeiten")} aria-label="Bearbeiten"><Icon name="edit" /></a>
            <IconButton icon="more" label="Weitere Aktionen" onClick={() => setMenu((m) => !m)} />
          </>
        }
      />
      {menu && (
        <div className="menu" role="menu" onClick={() => setMenu(false)}>
          <button role="menuitem" onClick={() => void share()}><Icon name="share" size={18} /> Teilen / Kopieren</button>
          <button role="menuitem" onClick={() => window.print()}><Icon name="file" size={18} /> Drucken</button>
          <button role="menuitem" onClick={() => void duplicate()}><Icon name="plus" size={18} /> Kopie anlegen</button>
          <button role="menuitem" className="danger-text" onClick={() => void remove()}><Icon name="trash" size={18} /> Löschen</button>
        </div>
      )}

      {imageIds.length > 0 && (
        <div className="gallery" aria-label="Bilder">
          {imageIds.map((iid) => (
            <button key={iid} className="gallery-item" onClick={() => setLightbox(iid)} aria-label="Bild vergrößern">
              <Img id={iid} which="thumb" rev={app.images.get(iid)?._rev} className="gallery-img" />
            </button>
          ))}
        </div>
      )}

      <div className="chips meta-chips">
        {recipe.categoryIds.map((c) => <Chip key={c}>{categoryName(c) || "?"}</Chip>)}
      </div>
      <p className="meta-line muted">
        {totalTimes.filter(([, v]) => v).map(([l, v]) => (<span key={l}><Icon name="clock" size={15} /> {l}: {fmtMinutes(v)}</span>))}
      </p>

      {recipe.language !== "de" || german ? (
        <section className="card lang-card" aria-label="Sprache">
          <div className="row between">
            <div>
              <strong>Sprache</strong>
              <div className="muted small">Original: {langName(recipe.language)}{german ? (german.auto ? " · Übersetzung maschinell erstellt – bitte prüfen" : " · Übersetzung bearbeitet") : ""}</div>
            </div>
            {german ? (
              <div className="seg" role="radiogroup" aria-label="Anzeigesprache">
                <button role="radio" aria-checked={view === "orig"} className={view === "orig" ? "on" : ""} onClick={() => setView("orig")}>Original</button>
                <button role="radio" aria-checked={view === "de"} className={view === "de" ? "on" : ""} onClick={() => setView("de")}>Deutsch</button>
              </div>
            ) : (
              <button className="btn" onClick={() => setTrSheet("create")} data-testid="translate-btn"><Icon name="globe" size={18} /> Ins Deutsche übersetzen</button>
            )}
          </div>
          {german && (
            <div className="row">
              <button className="btn ghost small-btn" onClick={() => setTrSheet("edit")}>Übersetzung bearbeiten</button>
            </div>
          )}
          {outdated && <p className="warn-text small">Das Original wurde nach der Übersetzung geändert. Bitte die Übersetzung prüfen.</p>}
        </section>
      ) : null}

      {(tr ? tr.description : recipe.description) && <p className="pre desc">{tr ? tr.description : recipe.description}</p>}

      <section aria-labelledby="h-ing">
        <div className="row between wrap">
          <h2 id="h-ing">Zutaten</h2>
          {recipe.servings !== null && target !== null ? (
            <div className="row scaler">
              <Stepper value={target} onChange={setServings} label="Portionen" />
              <span className="muted small">Portionen</span>
              {changed && <button className="btn ghost small-btn" onClick={() => setServings(recipe.servings)}>Original ({recipe.servings})</button>}
            </div>
          ) : (
            <span className="muted small">Keine Portionsangabe – Mengen können nicht umgerechnet werden.</span>
          )}
        </div>
        {changed && <p className="muted small">Mengen umgerechnet von {recipe.servings} auf {target} Portionen. Das gespeicherte Original bleibt unverändert.</p>}
        <ul className="ingredients" data-testid="ingredients">
          {scaled.map((s) => {
            const t = tr?.ingredients.find((i) => i.id === s.source.id);
            const name = t?.name || s.source.name;
            const note = t ? t.note : s.source.note;
            const head = s.source.group !== lastGroup && s.source.group ? <li className="group" key={`g-${s.source.id}`}>{s.source.group}</li> : null;
            lastGroup = s.source.group;
            return (
              <FragmentLi key={s.source.id} head={head}>
                <span className="qty">{s.quantityText}</span> <span className="ing-name">{name}</span>
                {note && <span className="muted">, {note}</span>}
              </FragmentLi>
            );
          })}
        </ul>
        {recipe.ingredients.length > 0 && (
          <button className="btn" onClick={() => setShopSheet(true)} data-testid="to-shopping"><Icon name="cart" size={18} /> Zur Einkaufsliste</button>
        )}
      </section>

      <section aria-labelledby="h-steps">
        <div className="row between">
          <h2 id="h-steps">Zubereitung</h2>
          <label className="switch small">
            <input type="checkbox" checked={awake} onChange={(e) => setAwake(e.target.checked)} />
            <span>Display anlassen</span>
          </label>
        </div>
        <ol className="steps">
          {(() => {
            let g: string | undefined;
            return recipe.steps.map((s, i) => {
              const text = tr?.steps.find((x) => x.id === s.id)?.text || s.text;
              const head = s.group && s.group !== g ? <li className="group" key={`g-${s.id}`} value={0}>{s.group}</li> : null;
              g = s.group;
              const done = doneSteps.has(s.id);
              return (
                <FragmentLi key={s.id} head={head} value={i + 1}>
                  <button className={`step ${done ? "done" : ""}`} aria-pressed={done} onClick={() => setDoneSteps((d) => { const n = new Set(d); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })}>
                    <span className="pre">{text}</span>
                  </button>
                </FragmentLi>
              );
            });
          })()}
        </ol>
        {recipe.steps.length === 0 && <p className="muted">Keine Zubereitungsschritte erfasst.</p>}
      </section>

      {(tr ? tr.notes : recipe.notes) && (
        <section>
          <h2>Notizen</h2>
          <p className="pre">{tr ? tr.notes : recipe.notes}</p>
        </section>
      )}

      <section className="source muted small" aria-label="Herkunft">
        <h2 className="sr-only">Herkunft</h2>
        {recipe.source.url && <p>Quelle: <a href={recipe.source.url} target="_blank" rel="noopener noreferrer">{recipe.source.title || recipe.source.url}</a>{recipe.source.author ? ` (${recipe.source.author})` : ""}</p>}
        {!recipe.source.url && recipe.source.kind !== "manual" && <p>Importiert aus: {({ photo: "Foto", image: "Bild", pdf: "PDF", text: "Text", web: "Webseite", other: "anderer Quelle" } as Record<string, string>)[recipe.source.kind] ?? recipe.source.kind}{recipe.source.author ? ` (${recipe.source.author})` : ""}</p>}
        {recipe.source.note && <p>{recipe.source.note}</p>}
        {imageIds.map((iid) => {
          const src = app.images.get(iid)?.source;
          if (!src || src.kind === "upload" || src.kind === "camera" || src.kind === "scan") return null;
          return (
            <p key={iid}>
              Bildquelle: {src.pageUrl ? <a href={src.pageUrl} target="_blank" rel="noopener noreferrer">{src.title || src.pageUrl}</a> : src.title || src.url || "unbekannt"}
              {src.author ? `, ${src.author}` : ""}{src.license ? `, Lizenz ${src.license}` : ""}{src.provider ? ` (${src.provider})` : ""}
            </p>
          );
        })}
        <p>Zuletzt geändert: {fmtDateTime(recipe.updatedAt)}{recipe.updatedByName ? ` auf „${recipe.updatedByName}“` : ""}</p>
      </section>

      {shopSheet && <ShopSheet recipe={recipe} scaled={scaled} tr={tr} onClose={() => setShopSheet(false)} />}
      {trSheet === "create" && <TranslateSheet recipe={recipe} onClose={() => setTrSheet(null)} onCreated={(t) => { setTrSheet("edit"); setView("de"); void t; }} />}
      {trSheet === "edit" && german && <TranslationEditor recipe={recipe} translation={german} onClose={() => setTrSheet(null)} />}
      {lightbox && <Lightbox id={lightbox} onClose={() => setLightbox(null)} />}
    </article>
  );
}

function FragmentLi({ head, children, value }: { head: React.ReactNode; children: React.ReactNode; value?: number }) {
  return (
    <>
      {head}
      <li value={value}>{children}</li>
    </>
  );
}

function Lightbox({ id, onClose }: { id: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void imageUrl(id, "file").then((u) => alive && setUrl(u));
    return () => { alive = false; };
  }, [id]);
  return (
    <div className="overlay lightbox" role="dialog" aria-modal="true" aria-label="Bild" onClick={onClose}>
      {url ? <img src={url} alt="Rezeptbild" /> : <Spinner />}
      <button className="icon-btn lightbox-x" aria-label="Schließen" onClick={onClose}><Icon name="x" /></button>
    </div>
  );
}

function ShopSheet({ recipe, scaled, tr, onClose }: { recipe: RecipeDoc; scaled: ReturnType<typeof scaleIngredients>; tr: TranslationDoc | null; onClose: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set(scaled.map((s) => s.source.id)));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const chosen = scaled.filter((s) => sel.has(s.source.id)).map((s) => {
      const t = tr?.ingredients.find((i) => i.id === s.source.id);
      return t?.name ? { ...s, source: { ...s.source, name: t.name } } : s;
    });
    if (!chosen.length) return toast("Bitte mindestens eine Zutat auswählen.", "error");
    setBusy(true);
    try {
      const r = await actions.addToShopping(draftsFromIngredients(chosen, { id: recipe._id, title: recipe.title }));
      toast(`Einkaufsliste: ${r.created} neu, ${r.updated} ergänzt.`, "ok");
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title="Zur Einkaufsliste" onClose={onClose}>
      <p className="muted small">Die aktuell angezeigten Mengen werden übernommen. Gleiche Zutaten werden zusammengefasst.</p>
      <div className="row">
        <button className="btn ghost small-btn" onClick={() => setSel(new Set(scaled.map((s) => s.source.id)))}>Alle</button>
        <button className="btn ghost small-btn" onClick={() => setSel(new Set())}>Keine</button>
      </div>
      <ul className="check-list">
        {scaled.map((s) => {
          const t = tr?.ingredients.find((i) => i.id === s.source.id);
          return (
            <li key={s.source.id}>
              <label className="check">
                <input type="checkbox" checked={sel.has(s.source.id)} onChange={(e) => setSel((o) => { const n = new Set(o); if (e.target.checked) n.add(s.source.id); else n.delete(s.source.id); return n; })} />
                <span>{[s.quantityText, t?.name || s.source.name].filter(Boolean).join(" ")}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="row end">
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn primary" disabled={busy} onClick={() => void submit()} data-testid="shop-confirm">{sel.size} Zutaten übernehmen</button>
      </div>
    </Sheet>
  );
}

function TranslateSheet({ recipe, onClose, onCreated }: { recipe: RecipeDoc; onClose: () => void; onCreated: (t: TranslationDoc) => void }) {
  const [caps, setCaps] = useState<Capabilities | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void getCaps().then(setCaps); }, []);

  const create = async (auto: boolean) => {
    setBusy(true);
    setError(null);
    try {
      let parts: Partial<TranslationDoc> = {};
      let provider: string | undefined;
      if (auto) {
        const r = await api.translate(translatableTexts(recipe), recipe.language, "de");
        parts = { ...translationParts(recipe, r.translations), auto: true };
        provider = r.provider;
      }
      const t = actions.newTranslation(recipe, "de", { ...parts, ...(provider ? { provider } : {}) });
      const saved = await actions.saveTranslation(t);
      toast(auto ? "Übersetzung erstellt – bitte prüfen." : "Vorlage angelegt – bitte übersetzen.", "ok");
      onCreated(saved);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canAuto = !!caps?.translate.available;
  return (
    <Sheet title="Ins Deutsche übersetzen" onClose={onClose}>
      <p>Die Übersetzung wird <strong>zusätzlich</strong> zum Original gespeichert. Das Original bleibt unverändert und jederzeit umschaltbar.</p>
      {caps === undefined && <Spinner label="Prüfe Server …" />}
      {caps === null && <p className="muted">Der Server ist gerade nicht erreichbar – automatische Übersetzung braucht eine Verbindung zum Heimserver. Du kannst die Übersetzung auch von Hand anlegen.</p>}
      {caps && !canAuto && <p className="muted">Auf dem Server ist keine automatische Übersetzung eingerichtet (optional, siehe Installationsanleitung). Du kannst die Übersetzung von Hand anlegen.</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="col">
        <button className="btn primary" disabled={!canAuto || busy} onClick={() => void create(true)}>{busy ? "Übersetze …" : "Automatisch übersetzen (Server)"}</button>
        <button className="btn" disabled={busy} onClick={() => void create(false)}>Von Hand übersetzen (Vorlage aus Original)</button>
      </div>
      <p className="muted small">Automatische Übersetzungen können Fehler enthalten – du kannst sie danach bearbeiten.</p>
    </Sheet>
  );
}

export { formatAmount };
