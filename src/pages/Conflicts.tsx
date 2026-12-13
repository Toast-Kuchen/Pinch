import { useEffect, useState } from "react";
import { fieldLabel, formatDayFull, formatQuantity, isDateKey, isPlanSlot, slotLabel, type Choice } from "@rezept/shared";
import { actions } from "../db/actions.js";
import type { ConflictDetail } from "../db/conflicts.js";
import { categoryName, recipeById, useApp } from "../db/store.js";
import { Empty, Header, Icon, Spinner, toast } from "../components/index.js";
import { fmtDateTime } from "../lib/format.js";
import { href, navigate } from "../lib/router.js";

const TYPE_LABEL: Record<string, string> = { recipe: "Rezept", translation: "Übersetzung", category: "Kategorie", shop: "Einkaufseintrag", plan: "Essensplan-Eintrag", image: "Bild" };

export function ConflictList() {
  const app = useApp();
  return (
    <div className="page">
      <Header title="Konflikte" back={href("einstellungen")} sub="Gleichzeitige Änderungen auf mehreren Geräten" />
      {app.conflicts.length === 0 ? (
        <Empty icon="check" title="Keine Konflikte">
          <p className="muted">Wenn dasselbe Rezept auf zwei Geräten gleichzeitig geändert wird, erscheint es hier. Nichts wird still überschrieben – du entscheidest.</p>
        </Empty>
      ) : (
        <>
          <p className="muted">Diese Einträge wurden auf mehreren Geräten unterschiedlich geändert. Beide Fassungen sind erhalten. Bitte wähle, was gelten soll.</p>
          <ul className="plain-list" data-testid="conflict-list">
            {app.conflicts.map((c) => (
              <li key={c.id}>
                <a className="list-row" href={href("konflikt", c.id)}>
                  <Icon name="warn" />
                  <span className="grow"><strong>{c.title || c.id}</strong><br /><span className="muted small">{TYPE_LABEL[c.type] ?? c.type}{c.otherRevs.length > 1 ? ` · ${c.otherRevs.length} abweichende Fassungen` : ""}</span></span>
                  <Icon name="right" />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function renderValue(field: string, v: unknown): string {
  if (v === undefined || v === null || v === "") return "–";
  if (typeof v === "boolean") return v ? "Ja" : "Nein";
  if (field === "ingredients" && Array.isArray(v))
    return (v as { amount: number | null; amountMax?: number | null; unit: string | null; name: string; note?: string }[])
      .map((i) => `• ${[formatQuantity(i), i.name].filter(Boolean).join(" ")}${i.note ? `, ${i.note}` : ""}`).join("\n") || "–";
  if (field === "steps" && Array.isArray(v)) return (v as { text: string }[]).map((s, i) => `${i + 1}. ${s.text}`).join("\n") || "–";
  if (field === "categoryIds" && Array.isArray(v)) return (v as string[]).map((id) => categoryName(id) || id).join(", ") || "–";
  if ((field === "extraTags" || field === "hiddenTags") && Array.isArray(v)) return (v as string[]).join(", ") || "–";
  if (field === "groups" && typeof v === "object" && !Array.isArray(v)) return Object.entries(v as Record<string, string>).map(([k, x]) => `${k} → ${x}`).join("\n") || "–";
  if ((field === "imageIds" || field === "recipeRefs") && Array.isArray(v)) return `${v.length} Eintrag/Einträge`;
  if (field === "times" && typeof v === "object") {
    const t = v as Record<string, number | null>;
    return [t["prepMinutes"] ? `Vorbereiten ${t["prepMinutes"]} Min.` : "", t["cookMinutes"] ? `Kochen ${t["cookMinutes"]} Min.` : "", t["restMinutes"] ? `Ruhen ${t["restMinutes"]} Min.` : ""].filter(Boolean).join(", ") || "–";
  }
  if (field === "source" && typeof v === "object") {
    const s = v as { kind?: string; url?: string; title?: string; author?: string };
    return [s.url, s.title, s.author, s.kind && s.kind !== "manual" ? `(${s.kind})` : ""].filter(Boolean).join(" · ") || "–";
  }
  if (field === "slot" && isPlanSlot(v)) return slotLabel(v);
  if (field === "date" && isDateKey(v)) return formatDayFull(v);
  if (field === "recipeId" && typeof v === "string") return recipeById(v)?.title ?? "Rezept nicht mehr vorhanden";
  if (typeof v === "string" || typeof v === "number") return String(v);
  return JSON.stringify(v, null, 1);
}

export function ConflictDetailPage({ id }: { id: string }) {
  const app = useApp();
  const [d, setD] = useState<ConflictDetail | null | undefined>(undefined);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const x = await actions.loadConflict(id);
      setD(x);
      setChoices({});
    } catch (e) {
      toast((e as Error).message, "error");
      setD(null);
    }
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id, app.conflicts.length]);

  if (d === undefined) return <div className="page"><Header title="Konflikt" back={href("konflikte")} /><Spinner label="Lade …" /></div>;
  if (d === null)
    return (
      <div className="page">
        <Header title="Konflikt" back={href("konflikte")} />
        <Empty icon="check" title="Erledigt"><p className="muted">Dieser Konflikt ist nicht mehr vorhanden.</p><a className="btn" href={href("konflikte")}>Zur Liste</a></Empty>
      </div>
    );

  const meta = (x: Record<string, unknown>) => `${(x["updatedByName"] as string) || (x["updatedBy"] as string) || "unbekanntes Gerät"} · ${fmtDateTime(x["updatedAt"] as string)}`;
  const undecided = d.diffs.filter((x) => !choices[x.field]);
  const title = String(d.current["title"] ?? d.current["name"] ?? d.id);

  const apply = async () => {
    setBusy(true);
    try {
      await actions.resolveConflict(d, choices);
      toast("Konflikt gelöst. Die Entscheidung wird auf alle Geräte übertragen.", "ok");
      const left = await actions.loadConflict(id);
      if (left) setD(left), setChoices({});
      else navigate("/konflikte", { replace: true });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const all = (c: Choice) => setChoices(Object.fromEntries(d.diffs.map((x) => [x.field, c])));

  return (
    <div className="page">
      <Header title="Konflikt lösen" back={href("konflikte")} sub={`${TYPE_LABEL[d.type] ?? d.type}: ${title}`} />
      <p className="muted">Dieser Eintrag wurde auf zwei Geräten gleichzeitig unterschiedlich geändert. Wähle für jedes abweichende Feld, welche Fassung gelten soll. Nichts geht verloren, bis du entscheidest.{d.moreRevs > 0 ? ` (Es gibt noch ${d.moreRevs} weitere abweichende Fassung(en); sie folgen nacheinander.)` : ""}</p>
      <div className="grid2 ver-head">
        <div className="card"><strong>Fassung A</strong><div className="muted small">{meta(d.current)}</div></div>
        <div className="card"><strong>Fassung B</strong><div className="muted small">{meta(d.other)}</div></div>
      </div>
      <div className="row wrap">
        <button className="btn" onClick={() => all("current")}>Alles aus A</button>
        <button className="btn" onClick={() => all("other")}>Alles aus B</button>
      </div>
      {d.diffs.length === 0 && <p className="muted">Die Fassungen unterscheiden sich nur in Metadaten (z. B. Zeitstempel). Du kannst sie zusammenführen.</p>}
      {d.diffs.map((x) => (
        <fieldset className="diff" key={x.field}>
          <legend>{fieldLabel(x.field)}</legend>
          <div className="grid2">
            {(["current", "other"] as const).map((side) => (
              <label key={side} className={`pick ${choices[x.field] === side ? "on" : ""}`}>
                <input type="radio" name={`c-${x.field}`} checked={choices[x.field] === side} onChange={() => setChoices((c) => ({ ...c, [x.field]: side }))} />
                <span className="small muted">{side === "current" ? "Fassung A" : "Fassung B"}</span>
                <span className="pre">{renderValue(x.field, side === "current" ? x.current : x.other)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="savebar">
        <a className="btn" href={href("konflikte")}>Später</a>
        <button className="btn primary" disabled={busy || (d.diffs.length > 0 && undecided.length > 0)} onClick={() => void apply()} data-testid="resolve">
          {undecided.length > 0 && d.diffs.length > 0 ? `Noch ${undecided.length} offen` : "Entscheidung speichern"}
        </button>
      </div>
    </div>
  );
}
