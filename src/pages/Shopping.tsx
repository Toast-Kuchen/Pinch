import { useMemo, useState } from "react";
import { AISLES, OTHER_AISLE, UNITS, aisleKey, aisleOf, formatAmount, formatQuantity, groupByAisle, isAisle, mergeDrafts, parseIngredientLine, parseQuantityPrefix, type ShopItemDoc } from "@rezept/shared";
import { actions } from "../db/actions.js";
import { setPrefs, useApp } from "../db/store.js";
import { Empty, Header, Icon, IconButton, Sheet, confirmDialog, toast } from "../components/index.js";
import { href } from "../lib/router.js";

const label = (i: ShopItemDoc) => [formatQuantity({ amount: i.amount, unit: i.unit }), i.name].filter(Boolean).join(" ");

export function Shopping() {
  const app = useApp();
  const [input, setInput] = useState("");
  const [edit, setEdit] = useState<ShopItemDoc | null>(null);
  const [menu, setMenu] = useState(false);
  const open = useMemo(() => app.shop.filter((i) => !i.checked), [app.shop]);
  const done = useMemo(() => app.shop.filter((i) => i.checked), [app.shop]);
  const memory = app.prefs.aisleMemory;
  const groups = useMemo(() => groupByAisle(open, memory), [open, memory]);
  const dupes = open.length - mergeDrafts(open.map((i) => ({ name: i.name, amount: i.amount, unit: i.unit, recipeRefs: i.recipeRefs }))).length;

  const add = async () => {
    const line = input.trim();
    if (!line) return;
    const p = parseIngredientLine(line);
    try {
      await actions.addManualShopItem(p.name || line, p.name ? p.amount : null, p.name ? p.unit : null);
      setInput("");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const share = async () => {
    const lines = groups.flatMap((g) => ["", `${g.aisle}:`, ...g.items.map((i) => `- ${label(i)}`)]);
    const text = ["Einkaufsliste", ...lines].join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "Einkaufsliste", text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Liste in die Zwischenablage kopiert.", "ok");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("Teilen nicht möglich.", "error");
    }
  };

  const clearDone = async () => {
    if (!(await confirmDialog(`${done.length} abgehakte Einträge von der Liste entfernen?`, { confirmLabel: "Entfernen", danger: true }))) return;
    await actions.removeShopItems(done);
  };

  const merge = async () => {
    const n = await actions.mergeShoppingDuplicates();
    toast(`${n} doppelte Einträge zusammengeführt.`, "ok");
  };

  const row = (i: ShopItemDoc) => (
    <li key={i._id} className={`shop-row ${i.checked ? "done" : ""}`}>
      <button type="button" className="shop-check" role="checkbox" aria-checked={i.checked} aria-label={`${label(i)} abhaken`} onClick={() => void actions.toggleShopItem(i._id)}>
        <span className="box">{i.checked && <Icon name="check" size={18} />}</span>
        <span className="shop-text">
          <span className="shop-main">{label(i)}</span>
          {(i.note || i.recipeRefs.length > 0) && (
            <span className="muted small">{[i.note, i.recipeRefs.length ? `für ${i.recipeRefs.map((r) => r.title).join(", ")}` : ""].filter(Boolean).join(" · ")}</span>
          )}
        </span>
      </button>
      <IconButton icon="edit" label={`${i.name} bearbeiten`} size={18} onClick={() => setEdit(i)} />
    </li>
  );

  return (
    <div className="page">
      <Header
        title="Einkaufsliste"
        sub={app.shop.length ? `${open.length} offen${done.length ? `, ${done.length} erledigt` : ""}` : undefined}
        actions={
          <>
            <IconButton icon="share" label="Liste teilen" onClick={() => void share()} disabled={open.length === 0} />
            <IconButton icon="more" label="Weitere Aktionen" onClick={() => setMenu((m) => !m)} />
          </>
        }
        menu={menu && (
          <div className="menu" role="menu" onClick={() => setMenu(false)}>
            <button type="button" role="menuitem" disabled={done.length === 0} onClick={() => void clearDone()}><Icon name="trash" size={18} /> Abgehakte entfernen</button>
            <button type="button" role="menuitem" disabled={dupes === 0} onClick={() => void merge()}><Icon name="refresh" size={18} /> Doppelte zusammenführen</button>
          </div>
        )}
      />
      <form className="row add-row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className="grow" aria-label="Eintrag hinzufügen" placeholder="z. B. 2 l Milch" value={input} onChange={(e) => setInput(e.target.value)} enterKeyHint="done" data-testid="shop-input" />
        <button className="btn primary" type="submit"><Icon name="plus" size={18} /> Hinzufügen</button>
      </form>

      {dupes > 0 && (
        <div className="banner info" role="status">
          <span>Gleiche Zutaten stehen mehrfach auf der Liste.</span>
          <button type="button" className="btn small-btn" onClick={() => void merge()}>Zusammenführen</button>
        </div>
      )}

      {app.shop.length === 0 ? (
        <Empty icon="cart" title="Die Liste ist leer">
          <p className="muted">Füge oben etwas hinzu – oder öffne ein Rezept und wähle „Zur Einkaufsliste“. Die Liste funktioniert auch offline im Laden.</p>
          <a className="btn" href={href()}>Zu den Rezepten</a>
        </Empty>
      ) : (
        <>
          <div data-testid="shop-open">
            {groups.length === 0 && <p className="muted">Alles abgehakt.</p>}
            {groups.map((g) => (
              <section key={g.aisle} className="aisle" data-testid="aisle" aria-label={g.aisle}>
                <h2 className="aisle-head">{g.aisle}<span className="muted small"> {g.items.length}</span></h2>
                <ul className="shop-list">{g.items.map(row)}</ul>
              </section>
            ))}
          </div>
          {done.length > 0 && (
            <>
              <div className="row between"><h2>Erledigt</h2><button type="button" className="btn ghost small-btn" onClick={() => void clearDone()}>Entfernen</button></div>
              <ul className="shop-list" data-testid="shop-done">{done.map(row)}</ul>
            </>
          )}
        </>
      )}
      {edit && <ShopEdit item={edit} memory={memory} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ShopEdit({ item, memory, onClose }: { item: ShopItemDoc; memory: Record<string, string>; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.amount === null ? "" : formatAmount(item.amount));
  const [unit, setUnit] = useState(item.unit ?? "");
  const [note, setNote] = useState(item.note ?? "");
  // "" = automatisch; sonst eine Kategorie (auch „Sonstiges“ ist wählbar)
  const remembered = memory[aisleKey(item.name)];
  const [aisle, setAisle] = useState(isAisle(remembered) || remembered === OTHER_AISLE ? remembered : "");
  const [err, setErr] = useState<string | null>(null);
  const auto = aisleOf(name, note) ?? OTHER_AISLE;

  const save = async () => {
    if (!name.trim()) return setErr("Bitte einen Namen eingeben.");
    let a: number | null = null;
    if (amount.trim()) {
      const p = parseQuantityPrefix(amount);
      if (p.amount === null || p.rest) return setErr("Die Menge ist nicht lesbar.");
      a = p.amount;
    }
    await actions.editShopItem(item._id, { name: name.trim(), amount: a, unit: unit || null, note: note.trim() });
    // Die Wahl gilt für diese Zutat auch bei künftigen Einträgen (nur auf diesem Gerät)
    const key = aisleKey(name.trim());
    const old = aisleKey(item.name);
    const next = { ...memory };
    if (old !== key) delete next[old];
    if (aisle) next[key] = aisle;
    else delete next[key];
    if (JSON.stringify(next) !== JSON.stringify(memory)) await setPrefs({ aisleMemory: next });
    onClose();
  };
  const remove = async () => {
    await actions.removeShopItems([item]);
    onClose();
  };
  return (
    <Sheet title="Eintrag bearbeiten" onClose={onClose}>
      <div className="grid3">
        <div className="field"><label htmlFor="se-a">Menge</label><input id="se-a" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="se-u">Einheit</label>
          <select id="se-u" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">–</option>
            {UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="se-n">Name</label><input id="se-n" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="se-no">Notiz</label><input id="se-no" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="field">
        <label htmlFor="se-k">Kategorie</label>
        <select id="se-k" value={aisle} onChange={(e) => setAisle(e.target.value)}>
          <option value="">Automatisch ({auto})</option>
          {[...AISLES, OTHER_AISLE].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <p className="muted small">Deine Wahl merkt sich Pinch für diese Zutat auf diesem Gerät.</p>
      </div>
      {err && <p className="error-text" role="alert">{err}</p>}
      <div className="row between">
        <button type="button" className="btn danger-outline" onClick={() => void remove()}>Entfernen</button>
        <button type="button" className="btn primary" onClick={() => void save()}>Speichern</button>
      </div>
    </Sheet>
  );
}
