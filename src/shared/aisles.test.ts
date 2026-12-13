import { describe, expect, it } from "vitest";
import { AISLES, OTHER_AISLE, aisleKey, aisleOf, aisleTerms, groupByAisle, isAisle, itemAisle, type Aisle } from "./aisles.js";

const OG: Aisle = "Obst & Gemüse";
const VR: Aisle = "Vorräte / Konserven & Grundnahrungsmittel";
const BF: Aisle = "Brot & Frühstück";
const BA: Aisle = "Backen";
const FF: Aisle = "Frisches Fleisch & Fisch";
const MI: Aisle = "Aufschnitt, Käse & Milchprodukte";
const HH: Aisle = "Haushalt";
const SA: Aisle = "Säfte";
const TK: Aisle = "Tiefkühlprodukte";

// erfundene und alltägliche Zutatennamen, wie sie in Rezepten stehen
const CASES: [string, Aisle | null][] = [
  // Obst & Gemüse
  ["Frühlingszwiebeln", OG], ["Zwiebeln", OG], ["rote Zwiebel", OG], ["Knoblauchzehen", OG], ["frischer Ingwer", OG],
  ["rote Paprika", OG], ["gelbe Paprika", OG], ["Paprikaschote", OG], ["Karotten", OG], ["Möhren", OG], ["Kartoffeln", OG],
  ["festkochende Kartoffeln", OG], ["Süßkartoffel", OG], ["Cherrytomaten", OG], ["Cherry-Tomaten", OG], ["Tomaten", OG],
  ["Salatgurke", OG], ["Zucchini", OG], ["Aubergine", OG], ["Brokkoli", OG], ["Blumenkohl", OG], ["Blattspinat", OG],
  ["Champignons", OG], ["Zitrone", OG], ["Zitronen", OG], ["Zitronenschale", OG], ["Zitronensaft", OG], ["Limettensaft", OG],
  ["Orange", OG], ["Äpfel", OG], ["Bananen", OG], ["Erdbeeren", OG], ["Heidelbeeren", OG], ["Avocado", OG],
  ["Petersilie", OG], ["Basilikum", OG], ["Schnittlauch", OG], ["frischer Koriander", OG], ["Lauch", OG], ["Rucola", OG],
  ["Eisbergsalat", OG], ["Suppengrün", OG], ["Zuckerschoten", OG], ["Rote Bete", OG], ["Bio-Zitronen", OG],
  ["Knoblauch", OG], ["Datteltomaten", OG], ["Honigmelone", OG], ["Sellerie", OG], ["Schalotten", OG],
  // Vorräte
  ["Reis oder Nudeln nach Wahl", VR], ["Spaghetti", VR], ["Penne", VR], ["Basmatireis", VR], ["Milchreis", VR], ["Nudeln", VR],
  ["Sojasauce", VR], ["Sojasoße", VR], ["Olivenöl", VR], ["Öl", VR], ["Sonnenblumenöl", VR], ["Salz", VR], ["Salz und Pfeffer", VR],
  ["Pfeffer", VR], ["Zimt", VR], ["Muskatnuss", VR], ["Paprikapulver", VR], ["Paprika edelsüß", VR], ["Currypulver", VR],
  ["Gemüsebrühe", VR], ["Hühnerbrühe", VR], ["Tomatenmark", VR], ["passierte Tomaten", VR], ["gehackte Tomaten (Dose)", VR],
  ["Tomaten aus der Dose", VR], ["Kokosmilch", VR], ["Kidneybohnen", VR], ["Kichererbsen", VR], ["Linsen", VR], ["Couscous", VR],
  ["Mais (Dose)", VR], ["Thunfisch in Öl", VR], ["Senf", VR], ["Ketchup", VR], ["Balsamico", VR], ["Apfelessig", VR],
  ["Apfelmus", VR], ["Sauerkraut", VR], ["Oliven", VR], ["Sambal Oelek", VR], ["Currypaste", VR], ["Oregano", VR],
  ["Lorbeerblätter", VR], ["Mais", VR], ["Gewürzgurken", VR], ["Preiselbeeren", VR],
  // Brot & Frühstück
  ["Brot", BF], ["Vollkornbrot", BF], ["Brötchen", BF], ["Toastbrot", BF], ["Haferflocken", BF], ["Müsli", BF], ["Honig", BF],
  ["Marmelade", BF], ["Erdnussbutter", BF], ["Kaffee", BF], ["Kräutertee", BF], ["Tortilla-Wraps", BF], ["Fladenbrot", BF],
  // Backen
  ["Mehl", BA], ["Weizenmehl Type 405", BA], ["Dinkelvollkornmehl", BA], ["Zucker", BA], ["brauner Zucker", BA], ["Puderzucker", BA],
  ["Vanillezucker", BA], ["Vanilleschote", BA], ["Backpulver", BA], ["Natron", BA], ["Trockenhefe", BA], ["Hefe", BA],
  ["Puddingpulver", BA], ["Pudding-Pulver", BA], ["Speisestärke", BA], ["Kakaopulver", BA], ["Zartbitterschokolade", BA],
  ["Cashewnüsse", BA], ["gemahlene Mandeln", BA], ["Walnüsse", BA], ["Rosinen", BA], ["Kokosraspel", BA], ["Sonnenblumenkerne", BA],
  ["Sesam", BA], ["Gelatine", BA], ["Paniermehl", BA], ["Butterkekse", BA], ["Marzipan", BA], ["Löffelbiskuit", BA],
  // Fleisch & Fisch
  ["Hähnchenbrustfilet", FF], ["Hackfleisch", FF], ["Rinderhack", FF], ["Rindfleisch", FF], ["Schweinefilet", FF], ["Schweinebauch", FF],
  ["Putenbrust", FF], ["Lachsfilet", FF], ["Räucherlachs", FF], ["Garnelen", FF], ["Bacon", FF], ["Speckwürfel", FF],
  ["Bratwurst", FF], ["Hühnerbrust", FF], ["Kabeljau", FF], ["Lammkeule", FF], ["Rinderfilet", FF],
  // Aufschnitt, Käse & Milchprodukte
  ["Butter", MI], ["weiche Butter", MI], ["Milch", MI], ["Vollmilch", MI], ["Buttermilch", MI], ["Sahne", MI], ["Schlagsahne", MI],
  ["Quark", MI], ["Magerquark", MI], ["Joghurt", MI], ["Naturjoghurt", MI], ["Schmand", MI], ["Crème fraîche", MI], ["Frischkäse", MI],
  ["Eier", MI], ["Ei", MI], ["Eigelb", MI], ["Eiweiß", MI], ["Parmesan", MI], ["Mozzarella", MI], ["Feta", MI], ["geriebener Gouda", MI],
  ["Mascarpone", MI], ["Schinken", MI], ["Salami", MI], ["Leberwurst", MI], ["Schinkenwürfel", MI], ["Tofu", MI], ["Margarine", MI],
  ["Hafermilch", MI], ["Blätterteig", MI], ["Butterschmalz", MI], ["Vanillepudding", MI], ["Käse", MI],
  // Haushalt
  ["Backpapier", HH], ["Küchenpapier", HH], ["Alufolie", HH], ["Spülmittel", HH], ["Müllbeutel", HH], ["Frischhaltefolie", HH],
  ["Gefrierbeutel", HH], ["Zahnstocher", HH],
  // Säfte
  ["Orangensaft", SA], ["Apfelsaft", SA], ["Tomatensaft", SA], ["Mineralwasser", SA], ["Wasser", SA], ["Weißwein", SA],
  ["Rotwein", SA], ["trockener Weißwein", SA], ["Bier", SA], ["Sekt", SA], ["Rum", SA], ["Cola", SA], ["Apfelschorle", SA],
  // Tiefkühl
  ["TK-Erbsen", TK], ["Erbsen", TK], ["Tiefkühlspinat", TK], ["Spinat (TK)", TK], ["Spinat, tiefgekühlt", TK], ["Pommes", TK],
  ["Vanilleeis", TK], ["Eis", TK], ["Eiswürfel", TK], ["Fischstäbchen", TK], ["Himbeeren, gefroren", TK], ["Wokgemüse", TK],
  // aus der Stichprobe nachgetragen
  ["Götterspeise", null], ["Kartoffelknödel", VR], ["Semmelknödel", VR], ["Grüne Bohnen", OG], ["grüne Bohnen (frisch)", OG], ["Weiße Bohnen", VR],
  ["getrocknete Tomaten", VR], ["Zimtstange", VR], ["Topfen", MI], ["Schlagobers", MI], ["Pak Choi", OG], ["Hefezopf", BF],
  ["Sauerteig-Anstellgut", BA], ["Brandy", SA], ["Tortellini", VR], ["Eiscreme", TK], ["Schokoeis", TK],
  // nichts passt
  ["Frobnitz", null], ["", null],
];

describe("aisleOf", () => {
  it.each(CASES)("%s", (name, expected) => {
    expect(aisleOf(name)).toBe(expected);
  });

  it("Reis ist kein Eis und Schwein kein Wein", () => {
    expect(aisleOf("Jasminreis")).toBe(VR);
    expect(aisleOf("Wildreis")).toBe(VR);
    expect(aisleOf("Schweinegulasch")).toBe(FF);
    expect(aisleOf("Schweinenacken")).toBe(FF);
  });

  it("die Notiz kann die Kategorie ändern: tiefgekühlt, Dose", () => {
    expect(aisleOf("Spinat", "tiefgekühlt")).toBe(TK);
    expect(aisleOf("Spinat")).toBe(OG);
    expect(aisleOf("Ananas", "aus der Dose")).toBe(VR);
    expect(aisleOf("Ananas")).toBe(OG);
    expect(aisleOf("Mais", "TK")).toBe(TK);
  });

  it("Dose macht aus Getränken und Haushaltswaren keine Vorräte", () => {
    expect(aisleOf("Cola", "Dose")).toBe(SA);
    expect(aisleOf("Backpapier", "Dose")).toBe(HH);
  });

  it("ein genauerer Begriff schlägt das Wortende (Kokosmilch ist keine Milch, Erdnussbutter keine Butter)", () => {
    expect(aisleOf("Kokosmilch")).toBe(VR);
    expect(aisleOf("Milch")).toBe(MI);
    expect(aisleOf("Erdnussbutter")).toBe(BF);
    expect(aisleOf("Zitronensaft")).toBe(OG);
    expect(aisleOf("Saft")).toBe(SA);
  });

  it("Zahlen und Bindestriche stören nicht", () => {
    expect(aisleOf("2 Eier")).toBe(MI);
    expect(aisleOf("Bio-Eier")).toBe(MI);
    expect(aisleOf("Mehl (Type 550)")).toBe(BA);
  });

  it("kein Begriff steht in zwei Kategorien", () => {
    const seen = new Map<string, Aisle>();
    for (const { term, aisle } of aisleTerms()) {
      const prev = seen.get(term);
      expect(prev === undefined || prev === aisle, `${term}: ${prev} und ${aisle}`).toBe(true);
      seen.set(term, aisle);
    }
  });
});

describe("Kategorien", () => {
  it("es gibt genau die neun Kategorien in dieser Reihenfolge", () => {
    expect([...AISLES]).toEqual([
      "Obst & Gemüse",
      "Vorräte / Konserven & Grundnahrungsmittel",
      "Brot & Frühstück",
      "Backen",
      "Frisches Fleisch & Fisch",
      "Aufschnitt, Käse & Milchprodukte",
      "Haushalt",
      "Säfte",
      "Tiefkühlprodukte",
    ]);
    expect(isAisle("Backen")).toBe(true);
    expect(isAisle("Sonstiges")).toBe(false);
    expect(isAisle(null)).toBe(false);
  });

  it("aisleKey: Plural und Bio gelten als dieselbe Zutat", () => {
    expect(aisleKey("Zwiebeln")).toBe(aisleKey("Zwiebel"));
    expect(aisleKey("Bio-Zitronen")).toBe(aisleKey("Zitronen"));
    expect(aisleKey("Milch")).not.toBe(aisleKey("Mehl"));
  });

  it("eine Korrektur des Nutzers geht vor, auch gegen die Regeln; falsche Werte werden ignoriert", () => {
    const mem = { [aisleKey("Zwiebeln")]: "Haushalt", [aisleKey("Milch")]: "Quatsch" };
    expect(itemAisle({ name: "Zwiebeln" }, mem)).toBe(HH);
    expect(itemAisle({ name: "Zwiebel" }, mem)).toBe(HH);
    expect(itemAisle({ name: "Bio-Zwiebeln" }, mem)).toBe(HH);
    expect(itemAisle({ name: "Milch" }, mem)).toBe(MI);
    expect(itemAisle({ name: "Walnüsse" }, mem)).toBe(BA);
  });

  it("die Wahl „Sonstiges“ wird gemerkt, auch wenn die Regeln etwas finden", () => {
    const mem = { [aisleKey("Zwiebeln")]: OTHER_AISLE };
    expect(itemAisle({ name: "Zwiebeln" }, mem)).toBeNull();
    expect(groupByAisle([{ name: "Zwiebeln" }], mem).map((g) => g.aisle)).toEqual([OTHER_AISLE]);
  });

  it("groupByAisle: Reihenfolge der Liste, Sonstiges zuletzt, leere Gruppen entfallen, Reihenfolge innen bleibt", () => {
    const items = [
      { name: "Milch" }, { name: "Frobnitz" }, { name: "Zwiebeln" }, { name: "Butter" }, { name: "Mehl" }, { name: "Tomaten" },
    ];
    const g = groupByAisle(items);
    expect(g.map((x) => x.aisle)).toEqual([OG, BA, MI, OTHER_AISLE]);
    expect(g[0]?.items.map((i) => i.name)).toEqual(["Zwiebeln", "Tomaten"]);
    expect(g[2]?.items.map((i) => i.name)).toEqual(["Milch", "Butter"]);
    expect(groupByAisle([])).toEqual([]);
  });
});
