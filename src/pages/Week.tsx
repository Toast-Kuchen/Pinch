import { useEffect, useMemo, useRef, useState } from "react";
import {
  NOTE_MAX, SLOTS, TITLE_MAX, addDays, countLabel, entriesForSlot, entriesOfWeek, formatDay, formatDayShort, formatWeekRange,
  isDateKey, planAsText, planPdfTitle, resolveEntry, searchRecipes, slotLabel, startOfWeek, todayKey, weekDays, weekLabel, weekdayName,
  type PlanEntryDoc, type PlanSlot, type RecipeDoc,
} from "@rezept/shared";
import { actions } from "../db/actions.js";
import { recipeById, useApp } from "../db/store.js";
import { Chip, Empty, Header, Icon, IconButton, RecipeCover, Sheet, confirmDialog, toast } from "../components/index.js";
import { fmtMinutes, totalMinutes } from "../lib/format.js";
import { sharePlanPdf, shareText } from "../lib/print.js";
import { href } from "../lib/router.js";
import { coverOf } from "./RecipeList.js";

/** Wie viele Rezepte die Auswahl zeigt, bevor die Suche gebraucht wird (bei sehr großen Sammlungen bleibt die Liste flott) */
const PICK_LIMIT = 60;

export function Week({ day }: { day?: string | undefined }) {
  const app = useApp();
  const today = todayKey();
  const explicit = isDateKey(day);
  const start = startOfWeek(explicit ? day : today);
  const days = weekDays(start);
  const isCurrent = start === startOfWeek(today);
  const [add, setAdd] = useState<{ date: string; slot: PlanSlot } | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const todayRef = useRef<HTMLElement | null>(null);

  const inWeek = useMemo(() => entriesOfWeek(app.plan, start), [app.plan, start]);
  const title = (e: PlanEntryDoc) => resolveEntry(e, (id) => recipeById(id)?.title);

  // Ohne ausdrücklich gewählte Woche: zum heutigen Tag scrollen (am Sonntag sonst fünf Tage Weg)
  // (verzögert, denn die App setzt bei jedem Seitenwechsel selbst zuerst nach oben)
  useEffect(() => {
    if (explicit) return;
    const t = setTimeout(() => todayRef.current?.scrollIntoView({ block: "start" }), 0);
    return () => clearTimeout(t);
  }, [explicit]);

  const recipeTitle = (id: string) => recipeById(id)?.title;

  // Teilen: Text über das Teilen-Menü (sonst Zwischenablage) oder PDF; beides für die angezeigte Woche
  const shareWeek = async () => {
    try {
      const res = await shareText(planPdfTitle(start), planAsText(app.plan, start, recipeTitle));
      if (res === "copied") toast("Essensplan in die Zwischenablage kopiert.", "ok");
    } catch {
      toast("Teilen nicht möglich.", "error");
    }
  };

  const shareWeekPdf = async () => {
    try {
      const res = await sharePlanPdf(app.plan, start, recipeTitle);
      if (res === "downloaded") toast("PDF heruntergeladen.", "ok");
    } catch (e) {
      toast(`PDF nicht möglich: ${(e as Error).message}`, "error");
    }
  };

  const clearWeek = async () => {
    setMenu(false);
    if (inWeek.length === 0) return;
    if (!(await confirmDialog(`${countLabel(inWeek.length)} dieser Woche (${formatWeekRange(start)}) aus dem Plan entfernen? Die Rezepte selbst bleiben erhalten.`, { title: "Woche leeren?", confirmLabel: "Entfernen", danger: true }))) return;
    try {
      await actions.clearPlanRange(days[0] as string, days[6] as string);
      toast("Woche geleert.", "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <div className="page">
      <Header
        title="Essensplan"
        sub={`${weekLabel(start)}${inWeek.length ? ` · ${countLabel(inWeek.length)}` : ""}`}
        actions={<IconButton icon="more" label="Weitere Aktionen" onClick={() => setMenu((m) => !m)} />}
        menu={menu && (
          <div className="menu" role="menu" onClick={() => setMenu(false)} data-testid="week-menu">
            <button type="button" role="menuitem" disabled={inWeek.length === 0} onClick={() => void shareWeek()} data-testid="week-share"><Icon name="share" size={18} /> Teilen / Kopieren</button>
            <button type="button" role="menuitem" disabled={inWeek.length === 0} onClick={() => void shareWeekPdf()} data-testid="week-share-pdf"><Icon name="file" size={18} /> Als PDF teilen oder drucken</button>
            <button type="button" role="menuitem" disabled={inWeek.length === 0} onClick={() => void clearWeek()} data-testid="week-clear"><Icon name="trash" size={18} /> Woche leeren</button>
          </div>
        )}
      />

      <nav className="plan-nav" aria-label="Woche wählen">
        <a className="btn" href={href("woche", addDays(start, -7))} aria-label="Vorherige Woche" data-testid="week-prev"><Icon name="left" size={20} /></a>
        <div className="plan-range" aria-live="polite" data-testid="week-range">{formatWeekRange(start)}</div>
        <a className="btn" href={href("woche", addDays(start, 7))} aria-label="Nächste Woche" data-testid="week-next"><Icon name="right" size={20} /></a>
      </nav>
      {!isCurrent && (
        <p className="plan-back"><a className="btn small-btn" href={href("woche")} data-testid="week-today">Zur aktuellen Woche</a></p>
      )}

      {app.plan.length === 0 && (
        <div className="banner info" role="note" data-testid="plan-hint">
          <span>Tippe bei einer Mahlzeit auf ＋, um ein Rezept aus deiner Sammlung oder ein eigenes Gericht einzutragen. Der Plan bleibt auf diesem Gerät und steht in der Sicherungsdatei.</span>
        </div>
      )}

      {days.map((date) => {
        const isToday = date === today;
        return (
          <section
            key={date}
            className={`card plan-day ${isToday ? "today" : ""}`}
            aria-label={formatDay(date)}
            data-testid={`day-${date}`}
            ref={isToday ? (el) => { todayRef.current = el; } : undefined}
          >
            <h2 className="plan-day-h">
              <span>{weekdayName(date)}</span>
              <span className="muted small">{formatDayShort(date)}</span>
              {isToday && <span className="plan-today">Heute</span>}
            </h2>
            {SLOTS.map((s) => {
              const list = entriesForSlot(app.plan, date, s.id);
              return (
                <div className="plan-slot" key={s.id} role="group" aria-label={`${s.label}, ${formatDay(date)}`}>
                  <div className="plan-slot-head">
                    <span className="plan-slot-name">{s.label}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`${s.label} am ${formatDay(date)}: Gericht eintragen`}
                      title="Gericht eintragen"
                      onClick={() => setAdd({ date, slot: s.id })}
                      data-testid={`plan-add-${date}-${s.id}`}
                    >
                      <Icon name="plus" />
                    </button>
                  </div>
                  {list.length > 0 && (
                    <ul className="plan-entries">
                      {list.map((e) => {
                        const r = title(e);
                        const rec = e.recipeId ? recipeById(e.recipeId) : undefined;
                        return (
                          <li className="plan-entry" key={e._id} data-testid="plan-entry" data-title={r.title}>
                            {rec ? (
                              <a className="plan-entry-main" href={href("rezept", rec._id)}>
                                <strong>{r.title}</strong>
                                {e.note && <span className="muted small">{e.note}</span>}
                              </a>
                            ) : (
                              <button type="button" className="plan-entry-main" onClick={() => setEditId(e._id)}>
                                <strong>{r.title}</strong>
                                {r.missing && <span className="warn-text small">Rezept nicht mehr vorhanden</span>}
                                {e.note && <span className="muted small">{e.note}</span>}
                              </button>
                            )}
                            <button type="button" className="icon-btn" aria-label={`${r.title}: bearbeiten, verschieben oder entfernen`} onClick={() => setEditId(e._id)} data-testid="plan-entry-menu">
                              <Icon name="more" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      {add && <AddSheet date={add.date} slot={add.slot} onClose={() => setAdd(null)} />}
      {editId && <EntrySheet id={editId} onClose={() => setEditId(null)} />}
    </div>
  );
}

function AddSheet({ date, slot, onClose }: { date: string; slot: PlanSlot; onClose: () => void }) {
  const app = useApp();
  const [mode, setMode] = useState<"recipes" | "free">("recipes");
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const results = useMemo(() => searchRecipes(app.index, { text: q }), [app.index, q]);
  const shown = results.slice(0, PICK_LIMIT);
  // Eigene Gerichte, die schon einmal eingetragen waren: schneller wieder gewählt als neu getippt
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of [...app.plan].filter((x) => !x.recipeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const k = e.title.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(e.title);
      if (out.length >= 8) break;
    }
    return out;
  }, [app.plan]);

  const finish = async (draft: Parameters<typeof actions.addPlanEntry>[0]) => {
    setBusy(true);
    setErr(null);
    try {
      await actions.addPlanEntry(draft);
      toast(`„${draft.title}“ eingetragen.`, "ok");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const pick = (r: RecipeDoc) => void finish({ date, slot, recipeId: r._id, title: r.title });

  return (
    <Sheet title={`${slotLabel(slot)} · ${formatDay(date)}`} onClose={onClose} wide>
      <div className="seg" role="radiogroup" aria-label="Art des Eintrags">
        <button type="button" role="radio" aria-checked={mode === "recipes"} className={mode === "recipes" ? "on" : ""} onClick={() => setMode("recipes")} data-testid="plan-mode-recipes">Aus meinen Rezepten</button>
        <button type="button" role="radio" aria-checked={mode === "free"} className={mode === "free" ? "on" : ""} onClick={() => setMode("free")} data-testid="plan-mode-free">Eigenes Gericht</button>
      </div>

      {mode === "recipes" ? (
        app.recipes.length === 0 ? (
          <Empty icon="book" title="Noch keine Rezepte">
            <p className="muted">Du kannst trotzdem planen: wähle „Eigenes Gericht“ und schreibe auf, was es geben soll.</p>
            <button type="button" className="btn" onClick={() => setMode("free")}>Eigenes Gericht eintragen</button>
          </Empty>
        ) : (
          <>
            <div className="searchbar plan-search">
              <Icon name="search" size={20} />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                aria-label="Rezepte durchsuchen"
                placeholder="Name, Zutat oder Schlagwort …"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                data-testid="plan-search"
              />
            </div>
            {shown.length === 0 ? (
              <p className="muted" data-testid="plan-none">Kein Rezept gefunden. Mit „Eigenes Gericht“ trägst du auch etwas ein, das nicht in der Sammlung steht.</p>
            ) : (
              <ul className="plan-picks" data-testid="plan-picks">
                {shown.map((r) => {
                  const rec = r.recipe;
                  const cover = coverOf(rec);
                  const mins = totalMinutes(rec.times);
                  return (
                    <li key={rec._id}>
                      <button type="button" className="plan-pick" disabled={busy} onClick={() => pick(rec)} data-testid="plan-pick" data-title={rec.title}>
                        <RecipeCover title={rec.title} id={cover} rev={cover ? app.images.get(cover)?._rev : undefined} className="thumb small-thumb" />
                        <span className="plan-pick-text">
                          <strong>{rec.title}</strong>
                          <span className="muted small">{[mins ? fmtMinutes(mins) : "", rec.servings ? `${rec.servings} Port.` : "", ...r.tags.slice(0, 2)].filter(Boolean).join(" · ")}</span>
                        </span>
                        <Icon name="plus" size={20} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {results.length > shown.length && <p className="muted small">{shown.length} von {results.length} Rezepten. Tippe oben einen Suchbegriff, um die Liste einzugrenzen.</p>}
          </>
        )
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void finish({ date, slot, title: name, note });
          }}
        >
          <p className="muted small">Für alles, was nicht in deiner Rezeptsammlung steht: Reste, Essen außer Haus, Lieferdienst, ein Gericht aus dem Kopf.</p>
          <div className="field">
            <label htmlFor="plan-free-name">Was gibt es?</label>
            <input id="plan-free-name" value={name} maxLength={TITLE_MAX} placeholder="z. B. Reste vom Sonntag" autoFocus onChange={(e) => setName(e.target.value)} enterKeyHint="done" data-testid="plan-free-name" />
          </div>
          {recent.length > 0 && (
            <div className="chips" role="group" aria-label="Zuletzt eingetragene Gerichte">
              {recent.map((t) => <Chip key={t} onClick={() => setName(t)} testId="plan-recent">{t}</Chip>)}
            </div>
          )}
          <div className="field">
            <label htmlFor="plan-free-note">Hinweis (optional)</label>
            <input id="plan-free-note" value={note} maxLength={NOTE_MAX} placeholder="z. B. Gäste, doppelte Menge" onChange={(e) => setNote(e.target.value)} data-testid="plan-free-note" />
          </div>
          {err && <p className="error-text" role="alert">{err}</p>}
          <div className="row end">
            <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
            <button type="submit" className="btn primary" disabled={busy || !name.trim()} data-testid="plan-free-add">Eintragen</button>
          </div>
        </form>
      )}
      {mode === "recipes" && err && <p className="error-text" role="alert">{err}</p>}
    </Sheet>
  );
}

function EntrySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const app = useApp();
  const entry = app.plan.find((e) => e._id === id);
  const [name, setName] = useState(entry?.title ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [date, setDate] = useState(entry?.date ?? todayKey());
  const [slot, setSlot] = useState<PlanSlot>(entry?.slot ?? "mittag");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Der Eintrag ist weg (z. B. in einem anderen Fenster entfernt): Fenster schließen
  useEffect(() => {
    if (!entry) onClose();
  }, [entry, onClose]);
  if (!entry) return null;

  const r = resolveEntry(entry, (rid) => recipeById(rid)?.title);
  const rec = entry.recipeId ? recipeById(entry.recipeId) : undefined;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      toast(ok, "ok");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const save = () => run(() => actions.editPlanEntry(entry._id, { ...(entry.recipeId ? {} : { title: name }), note }), "Gespeichert.");
  const target = () => (isDateKey(date) ? date : "");
  const move = () => run(() => actions.movePlanEntry(entry._id, target(), slot), "Verschoben.");
  const copy = () => run(() => actions.copyPlanEntry(entry, target(), slot), "Kopiert.");
  const remove = async () => {
    if (!(await confirmDialog(`„${r.title}“ aus dem Plan entfernen?${rec ? " Das Rezept bleibt erhalten." : ""}`, { confirmLabel: "Entfernen", danger: true }))) return;
    await run(() => actions.removePlanEntries([entry]), "Entfernt.");
  };

  return (
    <Sheet title={r.title} onClose={onClose} wide>
      <p className="muted small">{slotLabel(entry.slot)} · {formatDay(entry.date)}{r.missing ? " · Rezept nicht mehr vorhanden" : ""}</p>
      {rec && <p><a className="btn" href={href("rezept", rec._id)} data-testid="plan-open-recipe"><Icon name="book" size={18} /> Rezept öffnen</a></p>}

      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {!entry.recipeId && (
          <div className="field">
            <label htmlFor="plan-edit-name">Name</label>
            <input id="plan-edit-name" value={name} maxLength={TITLE_MAX} onChange={(e) => setName(e.target.value)} data-testid="plan-edit-name" />
          </div>
        )}
        <div className="field">
          <label htmlFor="plan-edit-note">Hinweis</label>
          <input id="plan-edit-note" value={note} maxLength={NOTE_MAX} placeholder="z. B. Gäste, doppelte Menge" onChange={(e) => setNote(e.target.value)} data-testid="plan-edit-note" />
        </div>
        <div className="row end"><button type="submit" className="btn primary" disabled={busy} data-testid="plan-edit-save">Speichern</button></div>
      </form>

      <h3 className="plan-sub">Verschieben oder kopieren</h3>
      <div className="row wrap">
        <div className="field grow">
          <label htmlFor="plan-target-date">Tag</label>
          <input id="plan-target-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="plan-target-date" />
        </div>
        <div className="field grow">
          <label htmlFor="plan-target-slot">Mahlzeit</label>
          <select id="plan-target-slot" value={slot} onChange={(e) => setSlot(e.target.value as PlanSlot)} data-testid="plan-target-slot">
            {SLOTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      </div>
      <div className="row wrap">
        <button type="button" className="btn" disabled={busy || !isDateKey(date)} onClick={() => void move()} data-testid="plan-move">Hierher verschieben</button>
        <button type="button" className="btn" disabled={busy || !isDateKey(date)} onClick={() => void copy()} data-testid="plan-copy">Hierher kopieren</button>
      </div>

      {err && <p className="error-text" role="alert">{err}</p>}
      <hr />
      <button type="button" className="btn danger-outline" disabled={busy} onClick={() => void remove()} data-testid="plan-remove"><Icon name="trash" size={18} /> Aus dem Plan entfernen</button>
    </Sheet>
  );
}
