import { useState } from "react";
import { getDeviceInfo, getLocal, getState, refresh, useApp } from "../db/store.js";
import { analyzeFile, applyPlan, parseExportFile, type ApplyResult, type ImportPlan, type PlanUnit, type UnitAction } from "../db/transfer.js";
import { Empty, Header, Icon, Spinner, toast } from "../components/index.js";
import { fmtDateTime } from "../lib/format.js";
import { href } from "../lib/router.js";

type Phase =
  | { kind: "pick" }
  | { kind: "work"; label: string; done: number; total: number }
  | { kind: "preview"; plan: ImportPlan; selected: Set<string>; shop: boolean; mealPlan: boolean }
  | { kind: "done"; result: ApplyResult; conflicts: number };

const SECTIONS: { action: UnitAction; title: string; hint: string }[] = [
  { action: "conflict", title: "Auf beiden Geräten unterschiedlich geändert", hint: "Beide Fassungen bleiben erhalten. Danach entscheidest du unter „Mehr“ → „Konflikte“, was gelten soll." },
  { action: "restore", title: "Hier gelöscht, dort weiter bearbeitet", hint: "Mit Haken kommt das Rezept in der Fassung aus der Datei zurück." },
  { action: "delete", title: "In der Datei gelöscht", hint: "Nur mit Haken wird das Rezept auch hier gelöscht (samt Fotos und Übersetzungen). Ohne Haken bleibt es." },
  { action: "update", title: "Geändert", hint: "Die Datei enthält die weitergeführte Fassung. Hier hat sich seitdem nichts geändert." },
  { action: "add", title: "Neu", hint: "Diese Rezepte gibt es hier noch nicht." },
  { action: "extra", title: "Neue Übersetzungen", hint: "Das Rezept ist schon gleich, nur die Übersetzung ist neu." },
];

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function FileSyncPage() {
  const app = useApp();
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setPhase({ kind: "work", label: "Datei wird gelesen …", done: 0, total: 0 });
    try {
      const file = parseExportFile(await f.text());
      setPhase({ kind: "work", label: "Vergleiche mit den Rezepten auf diesem Gerät …", done: 0, total: file.docs.length });
      const plan = await analyzeFile(getLocal(), file, (done, total) => setPhase({ kind: "work", label: "Vergleiche mit den Rezepten auf diesem Gerät …", done, total }));
      setPhase({ kind: "preview", plan, selected: new Set(plan.units.filter((u) => u.checked).map((u) => u.id)), shop: false, mealPlan: false });
    } catch (e) {
      setError((e as Error).message);
      setPhase({ kind: "pick" });
    }
  };

  if (phase.kind === "pick" || phase.kind === "work") {
    return (
      <div className="page">
        <Header title="Datei einlesen" back={href("einstellungen")} sub="Sicherung oder Datei von einem anderen Gerät" />
        <section className="card">
          <p>Du siehst zuerst, was die Datei bringt. Erst nach deiner Bestätigung wird etwas übernommen.</p>
          <ul className="muted small">
            <li>Neue Rezepte werden ergänzt.</li>
            <li>Rezepte, die dort weitergeführt wurden, werden aktualisiert.</li>
            <li>Rezepte, die hier neuer sind, bleiben unverändert.</li>
            <li>Rezepte, die auf beiden Geräten unterschiedlich geändert wurden, behältst du in beiden Fassungen und entscheidest danach.</li>
            <li>Gelöschtes wird nur nach Rückfrage gelöscht.</li>
            <li>Einkaufsliste und Essensplan werden nicht abgeglichen.</li>
          </ul>
          {phase.kind === "work" ? (
            <Spinner label={phase.total > 0 && phase.done > 0 ? `${phase.label} (${phase.done} von ${phase.total})` : phase.label} />
          ) : (
            <label className="btn primary file-btn">
              <Icon name="file" size={18} /> Datei auswählen
              <input type="file" accept="application/json,.json" hidden data-testid="sync-file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
          {error && <p className="error-text" role="alert">{error}</p>}
        </section>
      </div>
    );
  }

  if (phase.kind === "done") {
    const r = phase.result;
    const parts = [
      r.added ? plural(r.added, "Rezept ergänzt", "Rezepte ergänzt") : "",
      r.updated ? `${r.updated} aktualisiert` : "",
      r.restored ? `${r.restored} wiederhergestellt` : "",
      r.deleted ? `${r.deleted} gelöscht` : "",
      r.extras ? plural(r.extras, "Übersetzung ergänzt", "Übersetzungen ergänzt") : "",
      r.conflicts ? plural(r.conflicts, "Konflikt zum Entscheiden", "Konflikte zum Entscheiden") : "",
    ].filter(Boolean);
    return (
      <div className="page">
        <Header title="Fertig" back={href("einstellungen")} />
        <Empty icon={r.failed.length ? "warn" : "check"} title={parts.length ? parts.join(", ") : "Alles übernommen"}>
          {r.failed.length > 0 && (
            <div className="banner warn" role="alert">
              <strong>Nicht alles ließ sich übernehmen:</strong>
              <ul>{r.failed.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </div>
          )}
          {phase.conflicts > 0 && <p><a className="btn primary" href={href("konflikte")} data-testid="to-conflicts">{plural(phase.conflicts, "Konflikt prüfen", "Konflikte prüfen")}</a></p>}
          <p><a className="btn" href={href()}>Zu den Rezepten</a></p>
        </Empty>
      </div>
    );
  }

  const { plan, selected, shop, mealPlan } = phase;
  const setSel = (next: Set<string>) => setPhase({ ...phase, selected: next });
  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const toggleSection = (units: PlanUnit[]) => {
    const n = new Set(selected);
    const all = units.every((u) => n.has(u.id));
    for (const u of units) {
      if (all) n.delete(u.id);
      else n.add(u.id);
    }
    setSel(n);
  };

  const changes = plan.units.length;
  const c = plan.categories;
  const hasCats = c.added.length + c.merged.length + c.changed.length + c.removed.length > 0;
  const nothing = changes === 0 && !hasCats && plan.shop.add.length === 0 && plan.mealPlan.add.length === 0;
  const canApply = selected.size > 0 || hasCats || (shop && plan.shop.add.length > 0) || (mealPlan && plan.mealPlan.add.length > 0);

  const apply = async () => {
    setBusy(true);
    try {
      const result = await applyPlan(getLocal(), plan, selected, getDeviceInfo(), { includeShop: shop, includeMealPlan: mealPlan });
      await refresh();
      const conflicts = getState().conflicts.length;
      setPhase({ kind: "done", result, conflicts });
      toast("Datei eingelesen.", "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const src = plan.source;
  return (
    <div className="page">
      <Header title="Das bringt die Datei" back={() => setPhase({ kind: "pick" })} sub={`Von „${src.device || "unbekanntes Gerät"}“, erstellt ${fmtDateTime(src.exportedAt)}`} />

      {plan.legacy && (
        <div className="banner info" role="status">
          Diese Datei stammt aus einer älteren Version und enthält keinen Änderungsverlauf. Es werden nur Rezepte ergänzt, die hier fehlen. Vorhandene bleiben unverändert.
        </div>
      )}

      {nothing && (
        <Empty icon="check" title="Nichts zu tun">
          <p className="muted">Alles aus dieser Datei ist schon auf diesem Gerät, oder die Rezepte hier sind neuer.{plan.unchanged > 0 ? ` (${plural(plan.unchanged, "Rezept", "Rezepte")} verglichen)` : ""}</p>
        </Empty>
      )}

      {SECTIONS.map((s) => {
        const units = plan.units.filter((u) => u.action === s.action);
        if (units.length === 0) return null;
        return (
          <section className="card" key={s.action} data-testid={`sync-${s.action}`}>
            <div className="row between wrap">
              <h2 className="sync-h">{s.title} <span className="muted">({units.length})</span></h2>
              {units.length > 1 && <button className="btn small-btn" onClick={() => toggleSection(units)}>{units.every((u) => selected.has(u.id)) ? "Keins" : "Alle"}</button>}
            </div>
            <p className="muted small">{s.hint}</p>
            <ul className="check-list">
              {units.map((u) => (
                <li key={u.id}>
                  <label className="check">
                    <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                    <span className="grow">
                      <strong>{u.title}</strong>
                      {u.extras.length > 0 && <span className="muted small"> · {u.extras.join(", ")}</span>}
                      {u.changed.length > 0 && <><br /><span className="small">Unterschiede: {u.changed.join(", ")}</span></>}
                      {(u.file || u.here) && (
                        <><br /><span className="muted small">
                          {u.file ? `Datei: ${fmtDateTime(u.file.at)}${u.file.by ? `, ${u.file.by}` : ""}` : ""}
                          {u.file && u.here ? " · " : ""}
                          {u.here ? `Hier: ${fmtDateTime(u.here.at)}${u.here.by ? `, ${u.here.by}` : ""}` : ""}
                        </span></>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {plan.unchanged > 0 && changes > 0 && <p className="muted small">{plural(plan.unchanged, "weiteres Rezept ist", "weitere Rezepte sind")} schon gleich oder hier neuer und bleibt unverändert.</p>}
      {plan.keptEdited.length > 0 && (
        <p className="muted small">Bleibt erhalten, weil hier seit dem Löschen in der Datei geändert: {plan.keptEdited.join(", ")}.</p>
      )}

      {hasCats && (
        <section className="card" data-testid="sync-categories">
          <h2 className="sync-h">Kategorien</h2>
          <ul className="muted small">
            {plan.categories.added.length > 0 && <li>Neu: {plan.categories.added.join(", ")}</li>}
            {plan.categories.merged.length > 0 && <li>Schon vorhanden und zusammengeführt: {plan.categories.merged.join(", ")}</li>}
            {plan.categories.changed.length > 0 && <li>Geändert: {plan.categories.changed.join(", ")}</li>}
            {plan.categories.removed.length > 0 && <li>In der Datei entfernt (hier nur, wenn kein Rezept sie mehr nutzt): {plan.categories.removed.join(", ")}</li>}
          </ul>
          <p className="muted small">Kategorien werden immer mit übernommen.</p>
        </section>
      )}

      {plan.shop.inFile > 0 && (
        <section className="card" data-testid="sync-shop">
          <h2 className="sync-h">Einkaufsliste</h2>
          <p className="muted small">Die Einkaufsliste gehört zum jeweiligen Gerät und wird nicht abgeglichen.{plan.shop.add.length === 0 ? " Alle Einträge der Datei sind hier schon vorhanden." : ""}</p>
          {plan.shop.add.length > 0 && (
            <label className="check">
              <input type="checkbox" checked={shop} onChange={(e) => setPhase({ ...phase, shop: e.target.checked })} data-testid="sync-shop-check" />
              <span>{plural(plan.shop.add.length, "fehlenden Eintrag", "fehlende Einträge")} der Datei trotzdem ergänzen (z. B. nach einer Wiederherstellung)</span>
            </label>
          )}
        </section>
      )}

      {plan.mealPlan.inFile > 0 && (
        <section className="card" data-testid="sync-plan">
          <h2 className="sync-h">Essensplan</h2>
          <p className="muted small">Der Essensplan gehört zum jeweiligen Gerät und wird nicht abgeglichen.{plan.mealPlan.add.length === 0 ? " Alle Einträge der Datei sind hier schon vorhanden." : ""}</p>
          {plan.mealPlan.add.length > 0 && (
            <label className="check">
              <input type="checkbox" checked={mealPlan} onChange={(e) => setPhase({ ...phase, mealPlan: e.target.checked })} data-testid="sync-plan-check" />
              <span>{plural(plan.mealPlan.add.length, "fehlenden Gerichte-Eintrag", "fehlende Gerichte-Einträge")} der Datei trotzdem ergänzen (z. B. nach einer Wiederherstellung)</span>
            </label>
          )}
        </section>
      )}

      <div className="savebar">
        <button className="btn" onClick={() => setPhase({ kind: "pick" })}>{nothing ? "Zurück" : "Abbrechen"}</button>
        {!nothing && (
          <button className="btn primary" disabled={busy || !canApply} onClick={() => void apply()} data-testid="sync-apply">
            {busy ? "Übernehme …" : selected.size > 0 ? `Übernehmen (${selected.size})` : "Übernehmen"}
          </button>
        )}
      </div>
      {/* Platz für die feste Leiste unten */}
      <div style={{ height: 72 }} aria-hidden="true" />
      {app.recipes.length === 0 && plan.units.length > 0 && <p className="muted small">Dieses Gerät hat noch keine Rezepte, die Datei wird komplett ergänzt.</p>}
    </div>
  );
}
