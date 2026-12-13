import { describe, expect, it } from "vitest";
import { MAX_TAGS, deriveTags, expandTags, recipeTags, tagCounts, type TagInput } from "./tags.js";
import type { CategoryDoc } from "./model.js";

const mk = (title: string, ings: (string | [string, string])[], steps: string[] = [], times: TagInput["times"] = {}, description = ""): TagInput => ({
  title,
  description,
  ingredients: ings.map((i) => (typeof i === "string" ? { name: i } : { name: i[0], note: i[1] })),
  steps: steps.map((text) => ({ text })),
  times,
});

describe("Gerichtsart", () => {
  it("erkennt das letzte Glied eines Kompositums im Titel", () => {
    expect(deriveTags(mk("Dinkel-Körner Brot", ["Dinkelmehl", "Wasser", "Salz"]))).toContain("Brot");
    expect(deriveTags(mk("Beispiel-Vollkornbrötchen", ["Mehl", "Wasser", "Salz"]))).toContain("Brötchen");
    expect(deriveTags(mk("Kartoffelsuppe", ["Kartoffeln", "Zwiebel", "Wasser"]))).toContain("Suppe");
    expect(deriveTags(mk("Käsekuchen", ["Quark", "Eier", "Zucker"]))[0]).toBe("Kuchen");
    expect(deriveTags(mk("Spaghetti Bolognese", ["Spaghetti", "Tomaten", "Zwiebel"]))).toContain("Pasta");
  });
  it("nimmt den Kern vor „mit“ und nicht die Beilage", () => {
    const t = deriveTags(mk("Pasta mit Pesto", ["Nudeln", "Basilikum", "Öl"]));
    expect(t).toContain("Pasta");
    expect(t).not.toContain("Soße");
  });
  it("Pfannkuchen ist Dessert und nicht auch Kuchen, Milchreis nicht Reisgericht, Reibekuchen Beilage", () => {
    const pk = deriveTags(mk("Pfannkuchen", ["Mehl", "Milch", "Eier"]));
    expect(pk).toContain("Dessert");
    expect(pk).not.toContain("Kuchen");
    expect(deriveTags(mk("Milchreis", ["Reis", "Milch", "Zucker"]))).toContain("Dessert");
    expect(deriveTags(mk("Milchreis", ["Reis", "Milch", "Zucker"]))).not.toContain("Reisgericht");
    expect(deriveTags(mk("Reibekuchen", ["Kartoffeln", "Ei", "Mehl"]))).toContain("Beilage");
    expect(deriveTags(mk("Gemüsereis", ["Reis", "Möhren", "Erbsen"]))).toContain("Reisgericht");
    expect(deriveTags(mk("Vanilleeis", ["Sahne", "Eigelb", "Zucker"]))).toContain("Eis");
  });
  it("nimmt höchstens zwei Gerichtsarten", () => {
    const t = deriveTags(mk("Linsen-Curry-Suppe-Salat", ["Linsen", "Curry", "Wasser"]));
    expect(t.filter((x) => ["Curry", "Suppe", "Salat"].includes(x))).toHaveLength(2);
  });
  it("greift ohne Titeltreffer auf einen Begriff zurück, der mindestens dreimal in den Schritten vorkommt", () => {
    const steps = ["Den Kuchen im Ofen backen.", "Den Kuchen abkühlen lassen.", "Den Kuchen in Stücke schneiden."];
    expect(deriveTags(mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], steps))).toContain("Kuchen");
    expect(deriveTags(mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], ["Den Kuchen backen.", "Den Kuchen kühlen."]))).not.toContain("Kuchen");
  });
  it("Creme ist mit Süße ein Dessert, ohne Süße und als Buttercreme oder Crème fraîche nicht", () => {
    const sweet = ["Zitronen", "Sahne", "Zucker", "Eier"];
    expect(deriveTags(mk("Zitronencreme", sweet, ["Sahne schlagen.", "Alles verrühren."]))).toContain("Dessert");
    expect(deriveTags(mk("Zitronen-Creme im Glas", sweet))).toContain("Dessert");
    expect(deriveTags(mk("Crème brûlée", ["Sahne", "Eigelb", "Vanille"]))).toContain("Dessert");
    expect(deriveTags(mk("Kräutercreme", ["Quark", "Kräuter", "Salz"]))).not.toContain("Dessert");
    expect(deriveTags(mk("Buttercreme", ["Butter", "Puderzucker", "Vanillezucker"]))).not.toContain("Dessert");
    expect(deriveTags(mk("Crème fraîche Dressing", ["Crème fraîche", "Zitrone", "Zucker"]))).not.toContain("Dessert");
    // Eiscreme bleibt Eis (kein zweites Gerichtsart-Schlagwort durch "creme")
    expect(deriveTags(mk("Eiscreme", ["Sahne", "Zucker", "Eigelb"]))).toEqual(expect.arrayContaining(["Eis"]));
    expect(deriveTags(mk("Eiscreme", ["Sahne", "Zucker", "Eigelb"]))).not.toContain("Dessert");
  });
  it("kennt Nachtisch, Nachspeise und Speisen wie Quarkspeise im Titel, aber nicht Vorspeise", () => {
    expect(deriveTags(mk("Schneller Nachtisch", ["Quark", "Obst", "Zucker"]))).toContain("Dessert");
    expect(deriveTags(mk("Fruchtige Nachspeise", ["Quark", "Obst", "Zucker"]))).toContain("Dessert");
    expect(deriveTags(mk("Quarkspeise", ["Quark", "Obst", "Zucker"]))).toContain("Dessert");
    expect(deriveTags(mk("Vorspeise Tomate Mozzarella", ["Tomaten", "Mozzarella", "Basilikum"]))).not.toContain("Dessert");
  });
  it("ein einzelnes Dessert/Nachtisch/Nachspeise in der Beschreibung genügt und steht vorn", () => {
    const ing = ["Zitronen", "Sahne", "Quark", "Honig"];
    // Der Titel allein sagt nichts ("Zitronenquark" ist kein bekanntes Muster), die Beschreibung schon.
    expect(deriveTags(mk("Zitronenquark", ing))).not.toContain("Dessert");
    expect(deriveTags(mk("Zitronenquark", ing, [], {}, "Ein einfaches Zitronencreme-Dessert für heiße Tage."))).toContain("Dessert");
    expect(deriveTags(mk("Zitronenquark", ing, [], {}, "Perfekt als Nachtisch."))).toContain("Dessert");
    expect(deriveTags(mk("Zitronenquark", ing, [], {}, "Passt zu jeder Nachspeise."))).toContain("Dessert");
    // Auch neben einem Titeltreffer, aber dann an erster Stelle (zusammen höchstens zwei Gerichtsarten).
    const k = deriveTags(mk("Käsekuchen", ["Quark", "Eier", "Zucker"], [], {}, "Ein cremiger Nachtisch."));
    expect(k.slice(0, 2)).toEqual(["Dessert", "Kuchen"]);
    // Ähnliche Wörter zählen nicht, andere Gerichtsarten bleiben bei der Dreimal-Regel.
    expect(deriveTags(mk("Zitronenquark", ing, [], {}, "Mit dem Dessertlöffel essen."))).not.toContain("Dessert");
    expect(deriveTags(mk("Omas Geheimrezept", ["Mehl", "Zucker", "Butter"], [], {}, "Dazu passt ein frischer Salat."))).not.toContain("Salat");
  });
  it("Zitronencreme-Dessert als Gesamtbild: Dessert, Einfach, vegetarisch", () => {
    const t = deriveTags(mk("Zitronencreme", ["Zitronen", "Sahne", "Zucker", "Eier"], ["Zitronen auspressen.", "Sahne schlagen.", "Alles mischen.", "Kalt stellen."], { totalMinutes: 90 }, "Ein einfaches Zitronencreme-Dessert."));
    expect(t).toEqual(["Dessert", "Einfach", "vegetarisch"]);
  });
});

describe("Zubereitung", () => {
  it("erkennt Sauerteig vor dem allgemeinen Backofen", () => {
    const t = deriveTags(mk("Roggenbrot", ["Mehl", "Roggenanstellgut", "Salz"], ["Teig 12 Stunden gehen lassen.", "Im Ofen bei 230 °C backen."]));
    expect(t).toContain("Sauerteig");
  });
  it("Hefeteig nur bei Hefe als Wort, nicht bei Hefeflocken", () => {
    expect(deriveTags(mk("Pizzateig", ["Mehl", "Hefe", "Wasser"], ["Ofen vorheizen."]))).toContain("Hefeteig");
    expect(deriveTags(mk("Cashew-Dip", ["Cashews", "Hefeflocken", "Zitrone"], ["Alles pürieren."]))).not.toContain("Hefeteig");
  });
  it("erkennt Grillen, Schmoren und Thermomix; Backofen nur als Auffangwert; höchstens zwei", () => {
    expect(deriveTags(mk("Gemüsespieße", ["Paprika", "Zucchini", "Öl"], ["Auf dem Grill garen."]))).toContain("Grillen");
    expect(deriveTags(mk("Gulaschtopf", ["Zwiebeln", "Paprika", "Öl"], ["Im Bräter schmoren lassen."]))).toContain("Schmoren");
    expect(deriveTags(mk("Gemüsebrei", ["Möhren", "Kartoffeln", "Wasser"], ["Im Mixtopf pürieren."]))).toContain("Thermomix");
    const t = deriveTags(mk("Schmorbraten", ["Zwiebeln", "Möhren", "Öl"], ["Im Bräter schmoren.", "Auf dem Grill nachgaren.", "Im Ofen backen."]));
    expect(t.filter((x) => ["Grillen", "Schmoren", "Backofen"].includes(x))).toHaveLength(2);
  });
});

describe("Aufwand", () => {
  it("Schnell bis 30 Minuten, Über Nacht ab 8 Stunden Ruhezeit oder per Text", () => {
    expect(deriveTags(mk("Tomatensalat", ["Tomaten", "Öl", "Salz"], ["Mischen."], { prepMinutes: 10 }))).toContain("Schnell");
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Kneten."], { prepMinutes: 20, restMinutes: 600 }))).toContain("Über Nacht");
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Den Teig über Nacht im Kühlschrank ruhen lassen."]))).toContain("Über Nacht");
    expect(deriveTags(mk("Teig", ["Mehl", "Wasser", "Salz"], ["Kneten."], { totalMinutes: 928 }))).toContain("Über Nacht");
  });
  it("Aufwendig bei sehr vielen Schritten oder Zutaten, Einfach bei wenig von beidem", () => {
    const many = Array.from({ length: 26 }, (_, i) => `Schritt ${i + 1}`);
    expect(deriveTags(mk("Torte", ["Mehl", "Eier", "Zucker"], many, { totalMinutes: 120 }))).toContain("Aufwendig");
    expect(deriveTags(mk("Rührei", ["Eier", "Butter", "Salz"], ["Braten.", "Servieren."]))).toContain("Einfach");
  });
  it("keine Aufwandsangabe ohne Anhaltspunkt", () => {
    const t = deriveTags(mk("Eintopf", ["a", "b", "c", "d", "e", "f", "g", "h"], ["1", "2", "3", "4", "5", "6", "7", "8"]));
    expect(t.some((x) => ["Schnell", "Einfach", "Aufwendig", "Über Nacht"].includes(x))).toBe(false);
  });
});

describe("Ernährung", () => {
  it("vegan, vegetarisch und keine Angabe bei Fleisch oder Fisch", () => {
    expect(deriveTags(mk("Linsensuppe", ["Rote Linsen", "Möhren", "Zwiebel", "Olivenöl"]))).toContain("vegan");
    expect(deriveTags(mk("Linsensuppe", ["Rote Linsen", "Möhren", "Sahne"]))).toContain("vegetarisch");
    expect(deriveTags(mk("Linsensuppe", ["Rote Linsen", "Möhren", "Honig"]))).toContain("vegetarisch");
    const meat = deriveTags(mk("Linsensuppe", ["Rote Linsen", "Möhren", "Speck"]));
    expect(meat).not.toContain("vegan");
    expect(meat).not.toContain("vegetarisch");
    expect(deriveTags(mk("Nudelpfanne", ["Nudeln", "Lachsfilet", "Zwiebel"]))).not.toContain("vegetarisch");
    expect(deriveTags(mk("Salat", ["Salat", "Garnelen", "Öl"]))).not.toContain("vegan");
  });
  it("pflanzliche Milch, Erdnussbutter, Wildreis und Zitronenrinde täuschen nicht", () => {
    expect(deriveTags(mk("Kokos-Curry", ["Kokosmilch", "Linsen", "Reis", "Curry"]))).toContain("vegan");
    expect(deriveTags(mk("Haferdrink-Porridge", ["Haferflocken", "Hafermilch", "Zimt"]))).toContain("vegan");
    expect(deriveTags(mk("Erdnuss-Soße", ["Erdnussbutter", "Sojasauce", "Limette"]))).toContain("vegan");
    expect(deriveTags(mk("Wildreis-Pfanne", ["Wildreis", "Möhren", "Zwiebel"]))).toContain("vegan");
    expect(deriveTags(mk("Zitronenkuchen", ["Mehl", "Zucker", ["Zitrone", "Rinde abgerieben"]]))).not.toContain("Fleischgericht");
    expect(deriveTags(mk("Salsa", ["Tomaten", "Zwiebel", "Fruchtfleisch von 1 Avocado"]))).toContain("vegan");
  });
  it("eine Anmerkung entschärft keine tierische Zutat", () => {
    const t = deriveTags(mk("Kuchen", [["Butter", "für den Apfelkuchen"], "Mehl", "Zucker"]));
    expect(t).not.toContain("vegan");
    expect(t).toContain("vegetarisch");
    expect(deriveTags(mk("Kuchen", ["vegane Butter", "Mehl", "Zucker"]))).toContain("vegan");
    expect(deriveTags(mk("Kuchen", ["Eiersatz", "Mehl", "Zucker"]))).toContain("vegan");
  });
  it("Mayonnaise gilt als Ei, Brühe ohne nähere Angabe verhindert jede Aussage", () => {
    expect(deriveTags(mk("Dip", ["Mayonnaise", "Kräuter", "Salz"]))).not.toContain("vegan");
    expect(deriveTags(mk("Gemüse", ["Möhren", "Brühwürfel", "Salz"]))).not.toContain("vegan");
    expect(deriveTags(mk("Gemüse", ["Möhren", "Gemüsebrühe", "Salz"]))).toContain("vegan");
  });
  it("trifft keine Aussage bei weniger als drei Zutaten", () => {
    const t = deriveTags(mk("Kleinigkeit", ["Mehl", "Wasser"]));
    expect(t).not.toContain("vegan");
  });
});

describe("Zusammenbau", () => {
  it("höchstens sechs, ohne Doppelte, ohne Datenbank", () => {
    const t = deriveTags(mk("Sauerteig-Pizza und Salat", ["Mehl", "Roggenanstellgut", "Hefe", "Tomaten"], ["Auf dem Grill backen.", "Im Ofen nachbacken."], { restMinutes: 900 }));
    expect(t.length).toBeLessThanOrEqual(MAX_TAGS);
    expect(new Set(t).size).toBe(t.length);
  });
  it("leeres Rezept ergibt keine Schlagworte", () => {
    expect(deriveTags(mk("", []))).toEqual([]);
  });
  it("alte Kategorien kommen zuerst und zählen als Schlagworte; gleichnamige entfallen", () => {
    const cats = [
      { _id: "category:1", name: "Wochenende" },
      { _id: "category:2", name: "brot" },
    ] as CategoryDoc[];
    const r = { ...mk("Dinkelbrot", ["Dinkelmehl", "Wasser", "Salz"]), categoryIds: ["category:1", "category:2"] };
    const t = recipeTags(r as never, cats);
    expect(t.slice(0, 2)).toEqual(["Wochenende", "brot"]);
    expect(t.filter((x) => x.toLowerCase() === "brot")).toHaveLength(1);
    expect(recipeTags({ ...r, categoryIds: ["category:fehlt"] } as never, cats)).toContain("Brot");
  });
  it("vegan zählt auch als vegetarisch", () => {
    expect(expandTags(["Suppe", "vegan"])).toEqual(["Suppe", "vegan", "vegetarisch"]);
    const c = tagCounts([["Suppe", "vegan"], ["Kuchen", "vegetarisch"], ["Suppe"]]);
    expect(c[0]).toEqual({ tag: "Suppe", count: 2 });
    expect(c.find((x) => x.tag === "vegetarisch")?.count).toBe(2);
  });
});

describe("Eis", () => {
  it("Joghurteis, Speiseeis, Sorbet und Eiscreme sind Eis, Reis und Milchreis nicht", () => {
    expect(deriveTags(mk("Cremiges Joghurteis", ["Joghurt", "Sahne", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Selbstgemachtes Speiseeis", ["Sahne", "Milch", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Erdbeer-Sorbet", ["Erdbeeren", "Zucker", "Zitrone"]))).toContain("Eis");
    expect(deriveTags(mk("Eiscreme mit Schokosoße", ["Sahne", "Schokolade", "Zucker"]))).toContain("Eis");
    expect(deriveTags(mk("Milchreis", ["Reis", "Milch", "Zucker"]))).not.toContain("Eis");
    expect(deriveTags(mk("Gebratener Reis", ["Reis", "Ei", "Möhren"]))).not.toContain("Eis");
    expect(deriveTags(mk("Eisbergsalat mit Gurke", ["Eisbergsalat", "Gurke", "Essig"]))).not.toContain("Eis");
    expect(deriveTags(mk("Eistee", ["Tee", "Zitrone", "Zucker"]))).not.toContain("Eis");
  });
  it("Eis zählt beim Filtern und Zählen auch als Dessert", () => {
    const eis = deriveTags(mk("Cremiges Joghurteis", ["Joghurt", "Sahne", "Zucker"]));
    expect(eis).not.toContain("Dessert");
    expect(expandTags(eis)).toContain("Dessert");
    const counts = tagCounts([eis, deriveTags(mk("Pudding", ["Milch", "Zucker", "Stärke"]))]);
    expect(counts.find((c) => c.tag === "Dessert")?.count).toBe(2);
    expect(counts.find((c) => c.tag === "Eis")?.count).toBe(1);
  });
});
