import { useEffect, useMemo, useRef, useState } from "react";
import { facetTags, matchesTags, searchRecipes, type RecipeDoc } from "@rezept/shared";
import { actions } from "../db/actions.js";
import { useApp } from "../db/store.js";
import { Chip, Empty, Header, Icon, IconButton, RecipeCover, toast } from "../components/index.js";
import { fmtMinutes, totalMinutes } from "../lib/format.js";
import { href, navigate } from "../lib/router.js";

interface Filters {
  text: string;
  ingredients: string[];
  mode: "all" | "any";
  /** gewählte Schlagworte (alle müssen passen) */
  tags: string[];
  favs: boolean;
  sort: "relevance" | "az" | "recent";
  ingOpen: boolean;
}

/** Bleibt beim Wechsel zwischen Seiten erhalten. */
let kept: Filters = { text: "", ingredients: [], mode: "all", tags: [], favs: false, sort: "az", ingOpen: false };

/** Aus der Rezeptansicht: die Liste mit genau diesem Schlagwort öffnen. */
export function showTag(tag: string): void {
  kept = { ...kept, text: "", ingredients: [], favs: false, tags: [tag] };
  navigate("/");
}

export const coverOf = (r: RecipeDoc): string | null => r.coverImageId ?? r.imageIds[0] ?? null;

export function RecipeList() {
  const app = useApp();
  const [f, setF] = useState<Filters>(kept);
  const [ingInput, setIngInput] = useState("");
  const update = (p: Partial<Filters>) => {
    kept = { ...kept, ...p };
    setF(kept);
  };

  const searching = f.text.trim() !== "" || f.ingredients.length > 0;
  // Erst alle Filter außer den Schlagworten, dann die Schlagworte: So zeigt die Leiste nur noch Schlagworte,
  // die bei den übrigen Rezepten vorkommen (Facetten).
  const base = useMemo(
    () => searchRecipes(app.index, { text: f.text, ingredients: f.ingredients, ingredientMode: f.mode, favoritesOnly: f.favs }),
    [app.index, f.text, f.ingredients, f.mode, f.favs],
  );
  const results = useMemo(() => {
    const res = f.tags.length > 0 ? base.filter((r) => matchesTags(r.tags, f.tags)) : base;
    if (f.sort === "az") return [...res].sort((a, b) => a.recipe.title.localeCompare(b.recipe.title, "de"));
    if (f.sort === "recent") return [...res].sort((a, b) => b.recipe.updatedAt.localeCompare(a.recipe.updatedAt));
    return res;
  }, [base, f.tags, f.sort]);
  const facets = useMemo(() => facetTags(base.map((r) => r.tags), f.tags), [base, f.tags]);

  // Nach dem Wählen steht das Gewählte vorn: die Leiste dorthin schieben, damit es nicht aus dem Bild wandert.
  const bar = useRef<HTMLDivElement>(null);
  const lastTags = useRef(f.tags.join("|"));
  useEffect(() => {
    const now = f.tags.join("|");
    if (now === lastTags.current) return;
    lastTags.current = now;
    const el = bar.current;
    if (!el) return;
    const first = el.querySelector<HTMLElement>("[data-first-tag]");
    el.scrollTo?.({ left: first ? Math.max(0, first.offsetLeft - 12) : 0, behavior: "smooth" });
  }, [f.tags]);

  const addIngredient = () => {
    const parts = ingInput.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    update({ ingredients: [...new Set([...f.ingredients, ...parts])] });
    setIngInput("");
  };
  const anyFilter = searching || f.tags.length > 0 || f.favs;
  const total = app.recipes.length;

  return (
    <div className="page">
      <Header
        title="Rezepte"
        sub={total === 0 ? undefined : anyFilter ? `${results.length} von ${total}` : `${total} ${total === 1 ? "Rezept" : "Rezepte"}`}
        actions={<a className="btn primary small-btn" href={href("neu")} data-testid="new-recipe"><Icon name="plus" size={18} /> Neu</a>}
      />

      {total === 0 ? (
        <Empty icon="book" title="Noch keine Rezepte">
          <p className="muted">Lege dein erstes Rezept an oder importiere eines aus eingefügtem Text.</p>
          <div className="row center">
            <a className="btn primary" href={href("neu")}>Rezept anlegen</a>
            <a className="btn" href={href("import")}>Importieren</a>
          </div>
        </Empty>
      ) : (
        <>
          <div className="searchbar">
            <Icon name="search" size={20} />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              aria-label="Rezepte durchsuchen"
              placeholder="Name, Zutat oder Schlagwort …"
              value={f.text}
              onChange={(e) => update({ text: e.target.value })}
              autoCapitalize="none"
              autoCorrect="off"
            />
          </div>

          <div className="filters" role="group" aria-label="Filter und Schlagworte" ref={bar} data-testid="filters">
            <Chip active={f.favs} onClick={() => update({ favs: !f.favs })} testId="chip-favs">♥ Favoriten</Chip>
            <Chip active={f.ingOpen || f.ingredients.length > 0} onClick={() => update({ ingOpen: !f.ingOpen })} testId="chip-ingredients">Zutaten-Suche{f.ingredients.length ? ` (${f.ingredients.length})` : ""}</Chip>
            {facets.length > 0 && <span className="filters-sep" aria-hidden="true" />}
            {facets.map(({ tag, count, selected }, i) => (
              <span key={tag} className="filters-tag" {...(i === 0 && selected ? { "data-first-tag": "" } : {})}>
                <Chip
                  active={selected}
                  onClick={() => update({ tags: selected ? f.tags.filter((x) => x !== tag) : [...f.tags, tag] })}
                  testId={`tag-${tag}`}
                >
                  {selected ? `✕ ${tag}` : <>{tag}<span className="chip-count">{count}</span></>}
                </Chip>
              </span>
            ))}
          </div>

          {(f.ingOpen || f.ingredients.length > 0) && (
            <section className="card ing-search" aria-label="Suche nach Zutaten">
              <label className="label" htmlFor="ing-in">Was hast du da?</label>
              <div className="row">
                <input
                  id="ing-in"
                  className="grow"
                  placeholder="z. B. Zucchini, Feta, Eier"
                  value={ingInput}
                  onChange={(e) => setIngInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addIngredient())}
                  autoCapitalize="none"
                />
                <button className="btn" onClick={addIngredient}>Hinzufügen</button>
              </div>
              {f.ingredients.length > 0 && (
                <>
                  <div className="chips">
                    {f.ingredients.map((i) => (
                      <Chip key={i} active onRemove={() => update({ ingredients: f.ingredients.filter((x) => x !== i) })}>{i}</Chip>
                    ))}
                  </div>
                  <div className="seg" role="radiogroup" aria-label="Zutaten-Modus">
                    <button role="radio" aria-checked={f.mode === "all"} className={f.mode === "all" ? "on" : ""} onClick={() => update({ mode: "all" })}>Alle enthalten</button>
                    <button role="radio" aria-checked={f.mode === "any"} className={f.mode === "any" ? "on" : ""} onClick={() => update({ mode: "any" })}>Mindestens eine</button>
                  </div>
                </>
              )}
            </section>
          )}

          <div className="row between list-tools">
            <span className="muted small">{anyFilter ? `${results.length} Treffer` : ""}</span>
            <label className="small sort">
              Sortierung{" "}
              <select value={f.sort} onChange={(e) => update({ sort: e.target.value as Filters["sort"] })} aria-label="Sortierung">
                <option value="az">A–Z</option>
                <option value="recent">Zuletzt geändert</option>
                <option value="relevance">Beste Treffer</option>
              </select>
            </label>
            {anyFilter && (
              <button className="btn ghost small-btn" onClick={() => { update({ text: "", ingredients: [], tags: [], favs: false }); setIngInput(""); }}>Zurücksetzen</button>
            )}
          </div>

          {results.length === 0 ? (
            <Empty icon="search" title="Nichts gefunden">
              <p className="muted">Probiere einen kürzeren Begriff oder entferne einen Filter.</p>
            </Empty>
          ) : (
            <ul className="recipe-list" data-testid="recipe-list">
              {results.map((r) => {
                const rec = r.recipe;
                const cover = coverOf(rec);
                const mins = totalMinutes(rec.times);
                return (
                  <li key={rec._id} className="recipe-card">
                    <a className="recipe-link" href={href("rezept", rec._id)} onClick={(e) => { e.preventDefault(); navigate(`/rezept/${encodeURIComponent(rec._id)}`); }}>
                      <RecipeCover title={rec.title} id={cover} rev={cover ? app.images.get(cover)?._rev : undefined} className="thumb" />
                      <div className="recipe-meta">
                        <strong className="recipe-title">{rec.title}</strong>
                        <span className="muted small">
                          {[mins ? fmtMinutes(mins) : "", rec.servings ? `${rec.servings} Port.` : "", ...r.tags.slice(0, 2)].filter(Boolean).join(" · ")}
                        </span>
                        {f.ingredients.length > 0 && r.missingIngredients.length > 0 && (
                          <span className="small warn-text">Fehlt: {r.missingIngredients.join(", ")}</span>
                        )}
                        {f.ingredients.length > 0 && r.missingIngredients.length === 0 && <span className="small ok-text">Alles da ✓</span>}
                      </div>
                    </a>
                    <IconButton
                      icon="heart"
                      label={rec.favorite ? "Favorit entfernen" : "Als Favorit markieren"}
                      active={rec.favorite}
                      onClick={() => void actions.toggleFavorite(rec._id).catch((e) => toast(e.message, "error"))}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
