import { describe, expect, it } from "vitest";
import {
  DISH_TAGS, FIXED_TAGS, MAX_TAGS, PROPERTY_TAGS, addTagEdit, applyTagEdits, canonicalTag, deriveTags, expandTags, facetTags, freeTags,
  matchesTags, recipeTags, removeTagEdit, suggestedTags, toggleTagEdit, type TagEdits, type TagInput,
} from "./tags.js";
import type { CategoryDoc } from "./model.js";

// Alle Rezepte in diesen Tests sind erfunden.
const mk = (title: string, ings: (string | [string, string])[], steps: string[] = [], times: TagInput["times"] = {}, description = ""): TagInput => ({
  title,
  description,
  ingredients: ings.map((i) => (typeof i === "string" ? { name: i } : { name: i[0], note: i[1] })),
  steps: steps.map((text) => ({ text })),
  times,
});
const dishOf = (title: string, ings: string[] = ["Mehl", "Wasser", "Salz"], description = ""): string[] =>
  deriveTags(mk(title, ings, [], {}, description)).filter((t) => (DISH_TAGS as readonly string[]).includes(t));

describe("Das feste Set", () => {
  it("hat 13 Gerichtsarten und 3 Eigenschaften, ohne Doppelte", () => {
    expect(DISH_TAGS).toHaveLength(13);
    expect(PROPERTY_TAGS).toEqual(["Schnell", "Einfach", "Über Nacht"]);
    expect(new Set(FIXED_TAGS).size).toBe(16);
  });
});

describe("Gerichtsart", () => {
  it("erkennt die Gerichtsarten, die der Nutzer kocht und backt", () => {
    const cases: [string, string][] = [
      ["Cremiges Joghurteis", "Eis"],
      ["Erdbeer-Sorbet", "Eis"],
      ["Käsekuchen", "Kuchen & Gebäck"],
      ["Schokoladentorte", "Kuchen & Gebäck"],
      ["Mürbe Plätzchen", "Kuchen & Gebäck"],
      ["Hefezopf", "Kuchen & Gebäck"],
      ["Tiramisu", "Dessert & Creme"],
      ["Panna cotta", "Dessert & Creme"],
      ["Götterspeise", "Dessert & Creme"],
      ["Dinkelbrot", "Brot & Brötchen"],
      ["Vollkornbrötchen", "Brot & Brötchen"],
      ["Laugenbrötchen", "Brot & Brötchen"],
      ["Pizza Margherita", "Pizza & Pinsa"],
      ["Pinsa Romana", "Pizza & Pinsa"],
      ["Elsässer Flammkuchen", "Pizza & Pinsa"],
      ["Rosmarin-Focaccia", "Pizza & Pinsa"],
      ["Zwiebelkuchen", "Herzhaftes Gebäck"],
      ["Quiche Lorraine", "Herzhaftes Gebäck"],
      ["Laugenbrezeln", "Herzhaftes Gebäck"],
      ["Kartoffelgratin", "Auflauf"],
      ["Nudelauflauf", "Auflauf"],
      ["Tomatensuppe", "Eintopf & Suppe"],
      ["Linseneintopf", "Eintopf & Suppe"],
      ["Spaghetti Bolognese", "Pasta & Reis"],
      ["Gemüse-Risotto", "Pasta & Reis"],
      ["Rindergulasch", "Hauptgericht"],
      ["Hähnchen-Curry", "Hauptgericht"],
      ["Reibekuchen", "Beilage"],
      ["Kartoffelpüree", "Beilage"],
      ["Gurkensalat", "Salat"],
      ["Hummus", "Dip & Soße"],
      ["Kräuterdip", "Dip & Soße"],
      ["Basilikum-Pesto", "Dip & Soße"],
    ];
    for (const [title, want] of cases) expect(dishOf(title), title).toEqual([want]);
  });
  it("vergibt höchstens eine Gerichtsart; bei mehreren Treffern gewinnt der höhere Vorrang", () => {
    expect(dishOf("Linsen-Curry-Suppe-Salat")).toEqual(["Eintopf & Suppe"]);
    expect(dishOf("Pizza-Quiche")).toEqual(["Pizza & Pinsa"]);
  });
  it("Pfannkuchen ist Dessert und nicht Kuchen, Milchreis nicht Reis, Reibekuchen Beilage", () => {
    expect(dishOf("Pfannkuchen", ["Mehl", "Milch", "Eier"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Milchreis", ["Reis", "Milch", "Zucker"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Gebratener Reis", ["Reis", "Ei", "Möhren"])).toEqual(["Pasta & Reis"]);
    expect(dishOf("Reibekuchen", ["Kartoffeln", "Zwiebel", "Mehl"])).toEqual(["Beilage"]);
  });
  it("nimmt den Kern vor „mit“ und nicht die Beilage", () => {
    expect(dishOf("Pasta mit Pesto", ["Nudeln", "Basilikum", "Öl"])).toEqual(["Pasta & Reis"]);
    expect(dishOf("Hefeklöße mit Kirschsoße", ["Mehl", "Hefe", "Kirschen"])).toEqual(["Beilage"]);
  });
  it("greift ohne Titeltreffer auf einen Begriff zurück, der mindestens dreimal in den Schritten vorkommt", () => {
    const steps = ["Den Kuchen im Ofen backen.", "Den Kuchen abkühlen lassen.", "Den Kuchen in Stücke schneiden."];
    expect(deriveTags(mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], steps))).toContain("Kuchen & Gebäck");
    expect(deriveTags(mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], ["Den Kuchen backen.", "Den Kuchen kühlen."]))).not.toContain("Kuchen & Gebäck");
  });
  it("Creme ist mit Süße ein Dessert, ohne Süße und als Buttercreme oder Crème fraîche nicht", () => {
    expect(dishOf("Zitronencreme", ["Zitronen", "Sahne", "Zucker"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Vanillecreme", ["Milch", "Vanille", "Stärke"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Kräutercreme", ["Frischkäse", "Kräuter", "Salz"])).toEqual([]);
    expect(dishOf("Buttercreme", ["Butter", "Zucker", "Vanille"])).toEqual([]);
    expect(dishOf("Zitronen Crème fraîche", ["Crème fraîche", "Zitronen", "Zucker"])).toEqual([]);
  });
  it("kennt Nachtisch, Nachspeise und Speisen wie Quarkspeise im Titel, aber nicht Vorspeise", () => {
    expect(dishOf("Erdbeer-Quarkspeise", ["Quark", "Erdbeeren", "Zucker"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Schneller Nachtisch", ["Quark", "Beeren"])).toEqual(["Dessert & Creme"]);
    expect(dishOf("Vorspeise", ["Oliven", "Brot"])).toEqual([]);
  });
  it("ein einzelnes Dessert/Nachtisch/Nachspeise in der Beschreibung genügt und steht vor dem Titel", () => {
    const ing = ["Zitronen", "Sahne", "Zucker"];
    expect(dishOf("Zitronenquark", ing, "Ein einfaches Dessert für Gäste.")).toEqual(["Dessert & Creme"]);
    expect(dishOf("Käsekuchen", ing, "Beliebter Nachtisch auf jedem Fest.")).toEqual(["Dessert & Creme"]);
    // Ähnliche Wörter zählen nicht, andere Gerichtsarten bleiben bei der Dreimal-Regel.
    expect(dishOf("Zitronenquark", ing, "Mit dem Dessertlöffel essen.")).toEqual([]);
    expect(dishOf("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], "Dazu passt ein frischer Salat.")).toEqual([]);
  });
  it("Zubereitungen, Getränke, Müsli und Marmelade bekommen keine Gerichtsart (die Suche findet sie)", () => {
    for (const t of ["Erdbeermarmelade", "Knuspermüsli", "Eistee", "Erdbeer-Smoothie", "Rührei", "Eisbergsalat-Rest"]) {
      expect(dishOf(t), t).not.toContain("Eis");
    }
    expect(dishOf("Erdbeermarmelade")).toEqual([]);
    expect(dishOf("Knuspermüsli")).toEqual([]);
    expect(dishOf("Erdbeer-Smoothie")).toEqual([]);
  });
  it("Eisbergsalat ist Salat, Reis und Milchreis sind kein Eis", () => {
    expect(dishOf("Eisbergsalat mit Gurke", ["Eisbergsalat", "Gurke", "Essig"])).toEqual(["Salat"]);
    expect(dishOf("Reis", ["Reis", "Wasser"])).not.toContain("Eis");
  });
});

describe("Eigenschaften", () => {
  it("Schnell bis 30 Minuten", () => {
    expect(deriveTags(mk("Tomatensalat", ["Tomaten", "Öl", "Salz"], ["Mischen."], { prepMinutes: 10 }))).toContain("Schnell");
    expect(deriveTags(mk("Tomatensalat", ["Tomaten", "Öl", "Salz"], ["Mischen."], { prepMinutes: 40 }))).not.toContain("Schnell");
    expect(deriveTags(mk("Tomatensalat", ["Tomaten", "Öl", "Salz"], ["Mischen."]))).not.toContain("Schnell"); // ohne Zeit keine Aussage
  });
  it("Über Nacht ab 8 Stunden Ruhezeit oder per Text und dann allein", () => {
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Kneten."], { prepMinutes: 20, restMinutes: 600 }))).toEqual(["Über Nacht"]);
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Den Teig über Nacht im Kühlschrank ruhen lassen."]))).toEqual(["Über Nacht"]);
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Kneten."], { totalMinutes: 928 }))).toEqual(["Über Nacht"]);
  });
  it("Einfach bei wenig Zutaten und Schritten, auch zusammen mit Schnell", () => {
    expect(deriveTags(mk("Rührei", ["Eier", "Butter", "Salz"], ["Braten.", "Servieren."]))).toEqual(["Einfach"]);
    expect(deriveTags(mk("Gurkensalat", ["Gurke", "Essig", "Öl"], ["Hobeln.", "Mischen."], { totalMinutes: 15 }))).toEqual(["Salat", "Schnell", "Einfach"]);
    const many = Array.from({ length: 8 }, (_, i) => `Schritt ${i + 1}`);
    expect(deriveTags(mk("Gulasch", ["Fleisch", "Zwiebeln", "Paprika"], many, { totalMinutes: 120 }))).not.toContain("Einfach");
  });
  it("keine Angabe ohne Anhaltspunkt, und „Aufwendig“ gibt es nicht mehr", () => {
    const t = deriveTags(mk("Eintopf", ["a", "b", "c", "d", "e", "f", "g", "h"], ["1", "2", "3", "4", "5", "6", "7", "8"]));
    expect(t.filter((x) => (PROPERTY_TAGS as readonly string[]).includes(x))).toEqual([]);
    const many = Array.from({ length: 26 }, (_, i) => `Schritt ${i + 1}`);
    expect(deriveTags(mk("Torte", ["Mehl", "Eier", "Zucker"], many, { totalMinutes: 120 }))).toEqual(["Kuchen & Gebäck"]);
  });
  it("Zubereitung und Ernährung sind keine Schlagworte mehr", () => {
    const t = deriveTags(mk("Sauerteig-Brot", ["Mehl", "Roggenanstellgut", "Hefe", "Wasser"], ["Auf dem Grill backen.", "Im Ofen nachbacken."], { restMinutes: 900 }));
    expect(t).toEqual(["Brot & Brötchen", "Über Nacht"]);
    const vegan = deriveTags(mk("Linsensuppe", ["Linsen", "Möhren", "Zwiebeln", "Wasser"], ["Kochen.", "Pürieren.", "Würzen."], { totalMinutes: 40 }));
    expect(vegan).not.toContain("vegan");
    expect(vegan).not.toContain("vegetarisch");
  });
});

describe("Zusammenbau", () => {
  it("höchstens drei, nur aus dem festen Set, ohne Doppelte", () => {
    const t = deriveTags(mk("Sauerteig-Pizza und Salat", ["Mehl", "Roggenanstellgut", "Hefe", "Tomaten"], ["Auf dem Grill backen.", "Im Ofen nachbacken."], { totalMinutes: 25 }));
    expect(t.length).toBeLessThanOrEqual(MAX_TAGS);
    expect(new Set(t).size).toBe(t.length);
    for (const x of t) expect(FIXED_TAGS).toContain(x);
  });
  it("leeres Rezept ergibt keine Schlagworte", () => {
    expect(deriveTags(mk("", []))).toEqual([]);
  });
  it("Zitronencreme-Dessert als Gesamtbild: Dessert & Creme, Einfach", () => {
    const t = deriveTags(mk("Zitronencreme", ["Zitronen", "Sahne", "Zucker", "Eier"], ["Zitronen auspressen.", "Sahne schlagen.", "Alles mischen.", "Kalt stellen."], { totalMinutes: 90 }, "Ein einfaches Zitronencreme-Dessert."));
    expect(t).toEqual(["Dessert & Creme", "Einfach"]);
  });
  it("Reihenfolge ist die des festen Sets: Gerichtsart, dann Eigenschaften", () => {
    const r = { ...mk("Gurkensalat", ["Gurke", "Essig", "Öl"], ["Hobeln.", "Mischen."], { totalMinutes: 15 }), categoryIds: [] as string[] };
    expect(recipeTags(r as never, [])).toEqual(["Salat", "Schnell", "Einfach"]);
  });
});

describe("Alte Namen und alte Kategorien", () => {
  it("canonicalTag kennt Namen des Sets und alte Bezeichnungen, sonst nichts", () => {
    expect(canonicalTag("Eintopf & Suppe")).toBe("Eintopf & Suppe");
    expect(canonicalTag("eintopf  &  suppe")).toBe("Eintopf & Suppe");
    expect(canonicalTag("Suppe")).toBe("Eintopf & Suppe");
    expect(canonicalTag("dessert")).toBe("Dessert & Creme");
    expect(canonicalTag("Brötchen")).toBe("Brot & Brötchen");
    expect(canonicalTag("Flammkuchen")).toBe("Pizza & Pinsa");
    expect(canonicalTag("Quiche")).toBe("Herzhaftes Gebäck");
    expect(canonicalTag("über nacht")).toBe("Über Nacht");
    expect(canonicalTag("Sauerteig")).toBeNull();
    expect(canonicalTag("vegan")).toBeNull();
    expect(canonicalTag("Familienklassiker")).toBeNull();
  });
  const cats = [
    { _id: "category:1", name: "Süß" },
    { _id: "category:2", name: "Dessert" },
    { _id: "category:3", name: "Deftig" },
  ] as CategoryDoc[];
  it("eine alte Kategorie mit Namen des Sets gilt als Schlagwort und geht der berechneten Gerichtsart vor", () => {
    const r = { ...mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], ["Backen."]), categoryIds: ["category:2"] };
    expect(suggestedTags(r as never, cats)).toEqual(["Dessert & Creme", "Einfach"]);
    const k = { ...mk("Käsekuchen", ["Quark", "Eier", "Zucker"], ["Backen."]), categoryIds: ["category:2"] };
    expect(suggestedTags(k as never, cats)).toEqual(["Dessert & Creme", "Einfach"]); // nicht zusätzlich Kuchen & Gebäck
  });
  it("andere alte Kategorien sind keine Schlagworte, bleiben aber als freie Wörter für die Suche", () => {
    const r = { ...mk("Käsekuchen", ["Quark", "Eier", "Zucker"]), categoryIds: ["category:1", "category:3", "category:fehlt"] };
    expect(recipeTags(r as never, cats)).toEqual(["Kuchen & Gebäck"]);
    expect(freeTags(r as never, cats)).toEqual(["Süß", "Deftig"]);
  });
});

describe("Eis", () => {
  it("Joghurteis, Speiseeis, Sorbet und Eiscreme sind Eis, Reis und Milchreis nicht", () => {
    expect(deriveTags(mk("Cremiges Joghurteis", ["Joghurt", "Sahne", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Selbstgemachtes Speiseeis", ["Sahne", "Milch", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Eiscreme mit Schokosoße", ["Sahne", "Schokolade", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Milchreis", ["Reis", "Milch", "Zucker"]))).not.toContain("Eis");
    expect(deriveTags(mk("Gebratener Reis", ["Reis", "Ei", "Möhren"]))).not.toContain("Eis");
    expect(deriveTags(mk("Eistee", ["Tee", "Zitrone", "Zucker"]))).not.toContain("Eis");
  });
  it("Eis zählt beim Filtern und in den Facetten auch als Dessert & Creme", () => {
    const eis = deriveTags(mk("Cremiges Joghurteis", ["Joghurt", "Sahne", "Zucker"]));
    expect(eis).not.toContain("Dessert & Creme");
    expect(expandTags(eis)).toContain("Dessert & Creme");
    expect(matchesTags(eis, ["Dessert & Creme"])).toBe(true);
    expect(matchesTags(eis, ["Dessert"])).toBe(true); // alter Name
  });
});

describe("Eigene Eingriffe in die Schlagworte", () => {
  // Zitronencreme-Dessert mit Beschreibung: vorgeschlagen werden Dessert & Creme und Einfach.
  const base = {
    ...mk("Zitronencreme", ["Zitronen", "Sahne", "Zucker", "Eier"], ["Zitronen auspressen.", "Sahne schlagen.", "Alles mischen.", "Kalt stellen."], { totalMinutes: 90 }, "Ein einfaches Zitronencreme-Dessert."),
    categoryIds: [] as string[],
  };
  const sug = suggestedTags(base as never);

  it("ohne Eingriffe ist alles wie vorgeschlagen", () => {
    expect(sug).toEqual(["Dessert & Creme", "Einfach"]);
    expect(recipeTags(base as never)).toEqual(sug);
    expect(applyTagEdits(sug, {})).toEqual(sug);
  });
  it("entfernen: ein vorgeschlagenes Schlagwort wird nur vermerkt, nichts anderes ändert sich", () => {
    const e = removeTagEdit({}, sug, "Einfach");
    expect(e).toEqual({ extraTags: undefined, hiddenTags: ["Einfach"] });
    expect(applyTagEdits(sug, e)).toEqual(["Dessert & Creme"]);
  });
  it("hinzufügen: ein Schlagwort des Sets kommt dazu, in der Reihenfolge des Sets, Doppelte entfallen", () => {
    const e = addTagEdit({}, sug, "Eis");
    expect(e).toEqual({ extraTags: ["Eis"], hiddenTags: undefined });
    expect(applyTagEdits(sug, e)).toEqual(["Eis", "Dessert & Creme", "Einfach"]);
    expect(addTagEdit(e, sug, "Eis")).toEqual(e);
    expect(addTagEdit({}, sug, "Einfach")).toEqual({ extraTags: undefined, hiddenTags: undefined }); // schon vorhanden
  });
  it("Namen außerhalb des Sets werden nicht mehr aufgenommen", () => {
    expect(addTagEdit({}, sug, "Familienklassiker")).toEqual({ extraTags: undefined, hiddenTags: undefined });
    expect(addTagEdit({}, sug, "Sauerteig")).toEqual({ extraTags: undefined, hiddenTags: undefined });
  });
  it("zurückholen: ein entferntes Schlagwort kommt zurück und ist nicht doppelt ergänzt", () => {
    const removed = removeTagEdit({}, sug, "Einfach");
    const back = addTagEdit(removed, sug, "Einfach");
    expect(back).toEqual({ extraTags: undefined, hiddenTags: undefined });
    expect(applyTagEdits(sug, back)).toEqual(sug);
  });
  it("ein eigenes Schlagwort entfernen streicht es; ist es auch vorgeschlagen, bleibt es als entfernt vermerkt", () => {
    const withEis = addTagEdit({}, sug, "Eis");
    expect(removeTagEdit(withEis, sug, "Eis")).toEqual({ extraTags: undefined, hiddenTags: undefined });
    const both: TagEdits = { extraTags: ["Einfach"] };
    expect(removeTagEdit(both, sug, "Einfach")).toEqual({ extraTags: undefined, hiddenTags: ["Einfach"] });
  });
  it("alte Namen in den Eingriffen gelten für das neue Set (hiddenTags „Dessert“ verbirgt „Dessert & Creme“)", () => {
    expect(applyTagEdits(sug, { hiddenTags: ["Dessert"] })).toEqual(["Einfach"]);
    expect(applyTagEdits(sug, { extraTags: ["Suppe"] })).toEqual(["Dessert & Creme", "Eintopf & Suppe", "Einfach"]);
    // Zurückholen eines mit altem Namen verborgenen Schlagworts
    expect(addTagEdit({ hiddenTags: ["Dessert"] }, sug, "Dessert & Creme")).toEqual({ extraTags: undefined, hiddenTags: undefined });
  });
  it("freie Wörter (frühere eigene Schlagworte) sind kein Schlagwort, bleiben aber erhalten und auffindbar", () => {
    const r = { ...base, extraTags: ["Familienklassiker", "Eis"] };
    expect(recipeTags(r as never)).toEqual(["Eis", "Dessert & Creme", "Einfach"]);
    expect(freeTags(r as never)).toEqual(["Familienklassiker"]);
    // Entfernen eines freien Worts: gestrichen
    expect(removeTagEdit({ extraTags: ["Familienklassiker", "Eis"] }, sug, "Familienklassiker")).toEqual({ extraTags: ["Eis"], hiddenTags: undefined });
  });
  it("die Eingriffe bleiben, wenn sich das Rezept ändert; neue Vorschläge kommen trotzdem dazu", () => {
    const edits = removeTagEdit({}, sug, "Einfach");
    const changed = { ...base, title: "Zitronencreme mit Eis", ...edits };
    // Titel „… mit Eis“: der Kern vor „mit“ bleibt die Creme; „Einfach“ bleibt entfernt
    expect(recipeTags(changed as never)).toEqual(["Dessert & Creme"]);
    const withSteps = { ...changed, steps: Array.from({ length: 30 }, (_, i) => ({ text: `Schritt ${i}` })), times: { totalMinutes: 20 } };
    expect(recipeTags(withSteps as never)).toEqual(["Dessert & Creme", "Schnell"]);
  });
  it("toggleTagEdit schaltet um: gesetzte entfernen, fehlende hinzufügen", () => {
    const off = toggleTagEdit({}, sug, sug, "Einfach");
    expect(applyTagEdits(sug, off)).toEqual(["Dessert & Creme"]);
    const on = toggleTagEdit(off, sug, ["Dessert & Creme"], "Einfach");
    expect(on).toEqual({ extraTags: undefined, hiddenTags: undefined });
    const other = toggleTagEdit({}, sug, sug, "Salat");
    expect(applyTagEdits(sug, other)).toEqual(["Dessert & Creme", "Salat", "Einfach"].sort((a, b) => FIXED_TAGS.indexOf(a) - FIXED_TAGS.indexOf(b)));
  });
});

describe("Schnellfilter mit Facetten", () => {
  // Vier erfundene Rezepte: Zitronencreme, Joghurteis, Gurkensalat, Nudelauflauf.
  const lists = [
    ["Dessert & Creme", "Einfach"],
    ["Eis", "Über Nacht"],
    ["Salat", "Schnell", "Einfach"],
    ["Auflauf"],
  ];
  it("ohne Auswahl: alle vorkommenden Schlagworte in der Reihenfolge des festen Sets, mit Anzahl (Eis zählt zu Dessert & Creme)", () => {
    expect(facetTags(lists, [])).toEqual([
      { tag: "Eis", count: 1, selected: false },
      { tag: "Dessert & Creme", count: 2, selected: false },
      { tag: "Auflauf", count: 1, selected: false },
      { tag: "Salat", count: 1, selected: false },
      { tag: "Schnell", count: 1, selected: false },
      { tag: "Einfach", count: 2, selected: false },
      { tag: "Über Nacht", count: 1, selected: false },
    ]);
  });
  it("nach „Einfach“ bleiben nur Schlagworte der übrigen Rezepte (Zitronencreme und Gurkensalat), das Gewählte steht vorn", () => {
    const f = facetTags(lists, ["Einfach"]);
    expect(f.map((x) => x.tag)).toEqual(["Einfach", "Dessert & Creme", "Salat", "Schnell"]);
    expect(f[0]).toEqual({ tag: "Einfach", count: 2, selected: true });
    expect(f.map((x) => x.tag)).not.toContain("Auflauf");
    expect(f.map((x) => x.tag)).not.toContain("Eis");
  });
  it("mehrfach gewählt: alle müssen passen, übrig bleibt, was dann noch vorkommt", () => {
    const f = facetTags(lists, ["Einfach", "Dessert & Creme"]);
    expect(f.map((x) => x.tag)).toEqual(["Einfach", "Dessert & Creme"]);
    expect(f.every((x) => x.selected && x.count === 1)).toBe(true);
    expect(facetTags(lists, ["Dessert & Creme", "Einfach"]).map((x) => x.tag)).toEqual(["Dessert & Creme", "Einfach"]); // Reihenfolge des Wählens
  });
  it("Eis gewählt: Dessert & Creme bleibt (Folgerung), alles andere verschwindet", () => {
    const f = facetTags(lists, ["Eis"]);
    expect(f.map((x) => x.tag)).toEqual(["Eis", "Dessert & Creme", "Über Nacht"]);
  });
  it("eine Auswahl ohne Treffer bleibt sichtbar und lässt sich abwählen", () => {
    const f = facetTags(lists, ["Auflauf", "Schnell"]);
    expect(f).toEqual([{ tag: "Auflauf", count: 0, selected: true }, { tag: "Schnell", count: 0, selected: true }]);
  });
  it("matchesTags: alle gewählten, mit Folgerung und alten Namen", () => {
    expect(matchesTags(["Salat", "Schnell"], [])).toBe(true);
    expect(matchesTags(["Salat", "Schnell"], ["Salat", "Schnell"])).toBe(true);
    expect(matchesTags(["Salat", "Schnell"], ["Salat", "Einfach"])).toBe(false);
    expect(matchesTags(["Eintopf & Suppe"], ["Suppe"])).toBe(true);
  });
});
