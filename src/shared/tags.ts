/**
 * Schlagworte: ein FESTES Set, berechnet aus Titel, Zutaten, Schritten und Zeiten eines Rezepts. Berechnete
 * Schlagworte werden nirgends gespeichert; sie ändern sich mit dem Rezept (und mit besseren Regeln in neuen
 * Versionen) und erzeugen deshalb keine Datenänderung und keine Konflikte beim Abgleich zwischen Geräten.
 *
 * Das Set (seit 2.7.0, Wunsch des Nutzers: wenige, feste Schlagworte; alles andere findet die Suche):
 *   13 Gerichtsarten ({@link DISH_TAGS}) und 3 Eigenschaften ({@link PROPERTY_TAGS}: Schnell, Einfach, Über Nacht).
 * Die Automatik vergibt höchstens EINE Gerichtsart und höchstens zwei Eigenschaften, also nie mehr als {@link MAX_TAGS}.
 * Zubereitung (Sauerteig, Backofen, Grillen …) und Ernährung (vegan, vegetarisch) sind KEINE Schlagworte mehr
 * (bis 2.6.2 gab es sie; sie stehen in der Git-Historie). Die Suche findet sie über Titel, Zutaten und Beschreibung.
 *
 * Alles sind einfache Regeln auf deutschen Wörtern, keine KI. Sie liegen bewusst nahe beieinander in
 * Tabellen, damit sich Regeln leicht ergänzen lassen. Hinweis: Reguläre Ausdrücke ohne Lookbehind,
 * weil ältere Safari-Versionen ihn nicht kennen.
 */
import type { CategoryDoc, RecipeDoc } from "./model.js";
import { normalizeText, tokenize } from "./text.js";

/** Die Gerichtsarten in der Reihenfolge, in der sie in Leiste und Formular stehen (süß, Backen, warm, kalt). */
export const DISH_TAGS = [
  "Eis",
  "Kuchen & Gebäck",
  "Dessert & Creme",
  "Brot & Brötchen",
  "Pizza & Pinsa",
  "Herzhaftes Gebäck",
  "Auflauf",
  "Eintopf & Suppe",
  "Pasta & Reis",
  "Hauptgericht",
  "Beilage",
  "Salat",
  "Dip & Soße",
] as const;
export type DishTag = (typeof DISH_TAGS)[number];

/** Eigenschaften: Schnell (bis 30 Minuten), Einfach (wenige Zutaten und Schritte), Über Nacht (lange Ruhe oder Gare). */
export const PROPERTY_TAGS = ["Schnell", "Einfach", "Über Nacht"] as const;

/** Das ganze feste Set in Anzeigereihenfolge. */
export const FIXED_TAGS: readonly string[] = [...DISH_TAGS, ...PROPERTY_TAGS];

/** Höchstens so viele Schlagworte vergibt die Automatik je Rezept: eine Gerichtsart und zwei Eigenschaften. */
export const MAX_TAGS = 3;

export interface TagInput {
  title: string;
  description?: string;
  notes?: string;
  ingredients: { name: string; note?: string }[];
  steps: { text: string }[];
  times?: { prepMinutes?: number | null; cookMinutes?: number | null; restMinutes?: number | null; totalMinutes?: number | null };
}

const tagKey = (t: string): string => normalizeText(t);

// ---------------------------------------------------------------- Namen und alte Bezeichnungen

/** Alte Bezeichnungen (Schlagworte bis 2.6.2, alte Kategorien) → Name im festen Set. Schlüssel normalisiert. */
const ALIASES: Record<string, string> = {
  kuchen: "Kuchen & Gebäck", torte: "Kuchen & Gebäck", torten: "Kuchen & Gebäck", geback: "Kuchen & Gebäck", kekse: "Kuchen & Gebäck",
  keks: "Kuchen & Gebäck", platzchen: "Kuchen & Gebäck", cookies: "Kuchen & Gebäck",
  dessert: "Dessert & Creme", desserts: "Dessert & Creme", nachtisch: "Dessert & Creme", nachspeise: "Dessert & Creme",
  susspeise: "Dessert & Creme", susspeisen: "Dessert & Creme", creme: "Dessert & Creme", cremes: "Dessert & Creme", pudding: "Dessert & Creme",
  brot: "Brot & Brötchen", brote: "Brot & Brötchen", brotchen: "Brot & Brötchen",
  pizza: "Pizza & Pinsa", pinsa: "Pizza & Pinsa", flammkuchen: "Pizza & Pinsa", focaccia: "Pizza & Pinsa",
  quiche: "Herzhaftes Gebäck", quiches: "Herzhaftes Gebäck",
  suppe: "Eintopf & Suppe", suppen: "Eintopf & Suppe", eintopf: "Eintopf & Suppe", eintopfe: "Eintopf & Suppe",
  pasta: "Pasta & Reis", nudeln: "Pasta & Reis", reis: "Pasta & Reis", reisgericht: "Pasta & Reis",
  curry: "Hauptgericht", burger: "Hauptgericht", sandwich: "Hauptgericht", fleischgericht: "Hauptgericht", hauptspeise: "Hauptgericht",
  hauptgerichte: "Hauptgericht",
  dip: "Dip & Soße", dips: "Dip & Soße", aufstrich: "Dip & Soße", sosse: "Dip & Soße", sossen: "Dip & Soße", sauce: "Dip & Soße",
  dressing: "Dip & Soße", pesto: "Dip & Soße",
  salate: "Salat", auflaufe: "Auflauf", beilagen: "Beilage",
};

const FIXED_BY_KEY = new Map(FIXED_TAGS.map((t) => [tagKey(t), t]));

/** Name im festen Set zu einer Bezeichnung (auch einer alten wie „Suppe“ oder „Dessert“); `null`, wenn sie nicht dazugehört. */
export function canonicalTag(name: string): string | null {
  const k = tagKey(name);
  return FIXED_BY_KEY.get(k) ?? ALIASES[k] ?? null;
}

/** Vergleichsschlüssel: alter und neuer Name desselben Schlagworts sind gleich. */
const identity = (t: string): string => tagKey(canonicalTag(t) ?? t);

const fixedIndex = (t: string): number => {
  const i = FIXED_TAGS.indexOf(t);
  return i < 0 ? FIXED_TAGS.length : i;
};
const sortFixed = (tags: readonly string[]): string[] => [...tags].sort((a, b) => fixedIndex(a) - fixedIndex(b) || a.localeCompare(b, "de"));
export const isDishTag = (t: string): boolean => (DISH_TAGS as readonly string[]).includes(t);

// ---------------------------------------------------------------- Gerichtsart

/**
 * Reihenfolge = Vorrang. Das Muster prüft ein normalisiertes Titelwort (Kompositum: das letzte Glied entscheidet).
 * Je Rezept wird die Gerichtsart mit dem höchsten Vorrang genommen.
 */
const DISH_RULES: [tag: DishTag, re: RegExp][] = [
  ["Beilage", /(reibekuchen|kartoffelpuffer|puffer|puree|knodel|klosse|kroketten|pommes|bratkartoffeln|rosti)$/],
  ["Brot & Brötchen", /(brotchen|semmeln?|schrippen?|laugenstangen?|brot|brote|baguette|ciabatta|pumpernickel|laib)$/],
  // Eis vor Dessert (und vor Kuchen/Soße): "Joghurteis" ist Eis. "Reis" und "Milchreis" enden zwar auf "eis", sind aber keins.
  ["Eis", /(eiscreme|eistorte|eiskuchen|eiskonfekt|eisbombe|eisbecher|eiskugeln?|gelato|sorbets?|granita|semifreddo)$|(^|[^r])eis$/],
  ["Dessert & Creme", /(dessert|nachtisch|nachspeise|susspeise|quarkspeise|gotterspeise|pudding|mousse|tiramisu|panna|cotta|parfait|trifle|flan|brulee|zabaglione|kaltschale|kompott|grutze|schmarrn|waffeln?|pfannkuchen|eierkuchen|crepes?|pancakes?|palatschinken|milchreis|griessbrei|griesbrei)$/],
  ["Pizza & Pinsa", /(pizza|pizzen|pinsa|pinse|calzone|flammkuchen|focaccia)$/],
  ["Herzhaftes Gebäck", /(quiche|quiches|zwiebelkuchen|speckkuchen|lauchkuchen|brezeln?|borek|piroggen|pasteten?|salzgeback|kasegeback)$/],
  ["Kuchen & Gebäck", /(kuchen|torte|torten|tarte|tartes|muffins?|cupcakes?|brownies?|cake|gugelhupf|strudel|biskuitrolle|stollen|geback|croissants?|plunder|hornchen|teilchen|schnecken?|berliner|krapfen|donuts?|zopf|hefezopf|platzchen|kekse?|cookies?|makronen|lebkuchen|spekulatius|kipferl)$/],
  ["Eintopf & Suppe", /(suppen?|eintopf|chowder|ramen|borschtsch)$/],
  ["Salat", /salate?$/],
  ["Pasta & Reis", /(nudeln?|pasta|spaghetti|lasagne|gnocchi|tortellini|ravioli|penne|tagliatelle|maultaschen|spatzle|makkaroni|cannelloni|fusilli|rigatoni|carbonara|bolognese|risotto|paella|pilaw|pilau|reispfanne|reisgericht|reis|biryani|sushi)$/],
  ["Auflauf", /(auflauf|auflaufe|gratin)$/],
  ["Hauptgericht", /(curry|burger|sandwich|wrap|wraps|toast|panini|bagel|braten|schnitzel|steak|gulasch|frikadellen?|bouletten|rouladen?|ragout|haxe|geschnetzeltes|bratwurst|pfanne|filet|chili|tajine|tagine)$/],
  ["Dip & Soße", /(aufstrich|streichcreme|dip|dips|hummus|humus|guacamole|tzatziki|sosse|sossen|sauce|saucen|pesto|dressing|marinade|ketchup|chutney|salsa|remoulade|mayonnaise|vinaigrette|bechamel)$/],
];

/** Wörter, nach denen der Titel nur noch Beilagen nennt ("Pasta MIT Pesto"): der Kern steht davor. */
const TITLE_BREAK = new Set(["mit", "und", "an", "auf", "in", "im", "vom", "von", "aus", "nach", "zu", "dazu", "ohne", "mal"]);

/**
 * "Creme" als letztes Glied ("Zitronencreme") ist nur mit Süße ein Dessert: "Kräutercreme" ist ein Aufstrich oder
 * Dip, "Buttercreme" ist eine Füllung, "Crème fraîche" eine Zutat. Süße = eine Zutat wie Zucker, Honig, Sirup,
 * Schokolade oder Vanille (normalisierter Zutatenname).
 */
const CREME = /creme$/;
const SWEET = /(zucker|honig|sirup|schokolade|kuvertur|vanille|agave|sussstoff|stevia|erythrit|xylit|marmelade|konfiture|karamell|krokant|nougat|marzipan|likor)/;

/**
 * Ausdrücklich genannte Gerichtsart in der BESCHREIBUNG: ein einziges Wort genügt und geht den Titeltreffern vor
 * ("Ein einfaches Zitronencreme-Dessert"). Bewusst nur für Wörter, die ein Rezept selbst als Art benennen; für alle
 * anderen Gerichtsarten gilt weiter die Dreimal-Regel unten ("Dazu passt Salat" soll keinen Salat ergeben).
 */
const DESCRIPTION_CUES: [tag: DishTag, re: RegExp][] = [
  ["Dessert & Creme", /(dessert|nachtisch|nachspeise)(s|e|n)?$/],
];

/** Die Gerichtsart des Rezepts (höchstens eine). */
function dishTags(input: TagInput): string[] {
  const titleWords = tokenize(input.title);
  const cut = titleWords.findIndex((w, i) => i > 0 && TITLE_BREAK.has(w));
  const core = cut > 0 ? titleWords.slice(0, cut) : titleWords;
  const sweet = input.ingredients.some((ing) => SWEET.test(normalizeText(ing.name)));
  const dessertRank = DISH_RULES.findIndex(([tag]) => tag === "Dessert & Creme");
  // Je Wort zählt nur die erste passende Regel ("Pfannkuchen" ist Dessert, nicht auch Kuchen); der höchste Vorrang gewinnt.
  const hit = (words: string[]): string[] => {
    const ranks = new Set<number>();
    words.forEach((w, k) => {
      let i = DISH_RULES.findIndex(([, re]) => re.test(w));
      if (i < 0 && sweet && CREME.test(w) && !w.startsWith("butter") && !/^(fraiche|fresh|double)/.test(words[k + 1] ?? "")) i = dessertRank;
      if (i >= 0) ranks.add(i);
    });
    return [...ranks].sort((a, b) => a - b).map((i) => DISH_RULES[i]![0]);
  };
  let tags = hit(core);
  if (tags.length === 0 && core.length < titleWords.length) tags = hit(titleWords);
  const cues = tokenize(input.description ?? "");
  const cued = DESCRIPTION_CUES.filter(([, re]) => cues.some((w) => re.test(w))).map(([tag]) => tag);
  if (cued.length > 0) return [cued[0]!];
  if (tags.length > 0) return [tags[0]!];

  // Kein Treffer im Titel: aus Beschreibung und Schritten den Begriff nehmen, der mindestens dreimal vorkommt.
  const words = tokenize([input.description ?? "", ...input.steps.map((s) => s.text)].join(" "));
  const counts = new Map<number, number>();
  for (const w of words) {
    const i = DISH_RULES.findIndex(([, re]) => re.test(w));
    if (i >= 0) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  const best = [...counts].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? [DISH_RULES[best[0]]![0]] : [];
}

// ---------------------------------------------------------------- Eigenschaften

function totalMinutes(t: TagInput["times"]): number {
  if (!t) return 0;
  return t.totalMinutes && t.totalMinutes > 0 ? t.totalMinutes : (t.prepMinutes ?? 0) + (t.cookMinutes ?? 0) + (t.restMinutes ?? 0);
}

const OVERNIGHT = /\b(uber nacht|ubernacht|nachtgare|am vorabend|am vortag|uber nacht im kuhlschrank)\b/;

/** „Über Nacht“ steht allein; sonst können „Schnell“ (bis 30 Minuten) und „Einfach“ (wenige Zutaten und Schritte) zusammen auftreten. */
function propertyTags(input: TagInput): string[] {
  const total = totalMinutes(input.times);
  const rest = input.times?.restMinutes ?? 0;
  const text = normalizeText([input.description ?? "", ...input.steps.map((s) => s.text)].join(" "));
  if (rest >= 480 || total >= 720 || OVERNIGHT.test(text)) return ["Über Nacht"];
  const out: string[] = [];
  if (total > 0 && total <= 30) out.push("Schnell");
  const nIng = input.ingredients.length;
  const nSteps = input.steps.length;
  if (nIng > 0 && nSteps > 0 && nIng <= 7 && nSteps <= 6) out.push("Einfach");
  return out;
}

// ---------------------------------------------------------------- Folgerung und Filter

/** Folgt aus dem Schlagwort (links) auch das rechte? („Eis“ ist auch „Dessert & Creme“) */
export const TAG_IMPLIES: Record<string, string[]> = { Eis: ["Dessert & Creme"] };

export function expandTags(tags: readonly string[]): string[] {
  const out = new Set(tags);
  for (const t of tags) for (const i of TAG_IMPLIES[t] ?? []) out.add(i);
  return [...out];
}

/** Hat ein Rezept mit diesen Schlagworten alle gewählten (mit Folgerung)? Ohne Auswahl: ja. */
export function matchesTags(tags: readonly string[], selected: readonly string[]): boolean {
  if (selected.length === 0) return true;
  const have = new Set(expandTags(tags).map(identity));
  return selected.every((s) => have.has(identity(s)));
}

export interface FacetTag {
  tag: string;
  /** Rezepte unter den übrigen, die dieses Schlagwort (zusätzlich zur Auswahl) haben; bei gewählten: alle übrigen */
  count: number;
  selected: boolean;
}

/**
 * Schnellfilter mit Facetten. `lists` = die Schlagworte der Rezepte, die alle ANDEREN Filter (Suche, Zutaten, Favoriten)
 * erfüllen; `selected` = die gewählten Schlagworte. Rückgabe: zuerst die gewählten (in der Reihenfolge des Wählens), dann
 * nur die Schlagworte, die bei den noch passenden Rezepten vorkommen, in der Reihenfolge des festen Sets, mit Anzahl.
 */
export function facetTags(lists: readonly (readonly string[])[], selected: readonly string[]): FacetTag[] {
  const matching = lists.filter((l) => matchesTags(l, selected));
  const counts = new Map<string, number>();
  for (const l of matching) for (const t of expandTags(l)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const chosen = new Set(selected.map(identity));
  const out: FacetTag[] = selected.map((tag) => ({ tag, count: matching.length, selected: true }));
  const rest = [...counts].filter(([t]) => !chosen.has(identity(t)));
  for (const [tag, count] of rest.sort((a, b) => fixedIndex(a[0]) - fixedIndex(b[0]) || a[0].localeCompare(b[0], "de"))) out.push({ tag, count, selected: false });
  return out;
}

// ---------------------------------------------------------------- Zusammenbau

/** Berechnete Schlagworte (ohne alte Kategorien): höchstens eine Gerichtsart, dann Eigenschaften. */
export function deriveTags(input: TagInput): string[] {
  const out: string[] = [];
  const push = (t: string | null) => { if (t && !out.includes(t)) out.push(t); };
  dishTags(input).forEach(push);
  propertyTags(input).forEach(push);
  return out.slice(0, MAX_TAGS);
}

export function tagInputOf(r: Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps" | "times">): TagInput {
  return { title: r.title, description: r.description, notes: r.notes, ingredients: r.ingredients, steps: r.steps, times: r.times };
}

type TagSource = Pick<RecipeDoc, "title" | "description" | "notes" | "ingredients" | "steps" | "times" | "categoryIds">;

/** Eingriffe des Nutzers in die automatischen Schlagworte (so stehen sie im Rezept: `extraTags`, `hiddenTags`). */
export interface TagEdits {
  extraTags?: string[];
  hiddenTags?: string[];
}

function categoryNames(r: Pick<TagSource, "categoryIds">, categories: readonly CategoryDoc[]): string[] {
  const byId = new Map(categories.map((c) => [c._id, c.name]));
  return (r.categoryIds ?? []).map((id) => (byId.get(id) ?? "").trim()).filter(Boolean);
}

/**
 * Vorgeschlagene Schlagworte ohne Eingriffe des Nutzers: die berechneten, dazu Schlagworte aus alten, von Hand vergebenen
 * Kategorien, die einem Namen des festen Sets entsprechen („Dessert“, „Suppe“ …). Deren Gerichtsart geht der berechneten vor.
 * Andere alte Kategorien („Süß“, „Deftig“) sind keine Schlagworte mehr, bleiben aber über die Suche auffindbar ({@link freeTags}).
 */
export function suggestedTags(r: TagSource, categories: readonly CategoryDoc[] = []): string[] {
  const derived = deriveTags(tagInputOf(r));
  const mapped = categoryNames(r, categories).map(canonicalTag).filter((t): t is string => !!t);
  const catDish = mapped.find(isDishTag);
  const out = new Set<string>(catDish ? [catDish, ...derived.filter((t) => !isDishTag(t))] : derived);
  for (const t of mapped) if (!isDishTag(t)) out.add(t);
  return sortFixed([...out]);
}

/** Eingriffe anwenden: eigene Schlagworte des festen Sets dazu, entfernte weg; in der Reihenfolge des festen Sets, ohne Doppelte. */
export function applyTagEdits(suggested: readonly string[], edits: TagEdits): string[] {
  const hidden = new Set((edits.hiddenTags ?? []).map(identity));
  const out = new Set<string>();
  for (const t of edits.extraTags ?? []) {
    const c = canonicalTag(t);
    if (c) out.add(c);
  }
  for (const t of suggested) {
    const c = canonicalTag(t);
    if (c && !hidden.has(identity(t))) out.add(c);
  }
  return sortFixed([...out]);
}

/** Alle Schlagworte eines Rezepts (fest, in Anzeigereihenfolge): vorgeschlagene mit den Eingriffen des Nutzers. */
export function recipeTags(r: TagSource & TagEdits, categories: readonly CategoryDoc[] = []): string[] {
  return applyTagEdits(suggestedTags(r, categories), r);
}

/**
 * Wörter, die nicht zum festen Set gehören, aber im Rezept stehen: alte Kategorien (z. B. „Süß“) und frühere eigene
 * Schlagworte (z. B. „Familienklassiker“). Sie sind keine Schlagworte mehr und erscheinen nicht in der Leiste, bleiben aber
 * in den Daten und werden bei der Suche gefunden. Ohne Doppelte.
 */
export function freeTags(r: TagSource & TagEdits, categories: readonly CategoryDoc[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of [...categoryNames(r, categories), ...(r.extraTags ?? [])]) {
    const name = t.trim();
    const key = tagKey(name);
    if (!name || canonicalTag(name) || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

const norm = (list: string[]): string[] | undefined => (list.length > 0 ? list : undefined);

/**
 * Schlagwort des festen Sets hinzufügen. Ein vorher entfernter Vorschlag wird zurückgeholt; ist das Wort schon da, ändert
 * sich nichts. Namen außerhalb des Sets werden nicht mehr aufgenommen. Rückgabe: die neuen Eingriffe (leere Listen fehlen,
 * damit unberührte Rezepte unverändert bleiben).
 */
export function addTagEdit(edits: TagEdits, suggested: readonly string[], tag: string): TagEdits {
  const c = canonicalTag(tag);
  const hiddenNow = edits.hiddenTags ?? [];
  const extra = [...(edits.extraTags ?? [])];
  if (!c) return { extraTags: norm(extra), hiddenTags: norm([...hiddenNow]) };
  const id = tagKey(c);
  const hidden = hiddenNow.filter((t) => identity(t) !== id);
  const showing = suggested.some((t) => identity(t) === id) || extra.some((t) => identity(t) === id);
  // Zurückgeholt (Vorschlag steht wieder da) oder schon vorhanden: nichts weiter. Sonst als eigenes Schlagwort anhängen,
  // auch wenn die Automatik es gerade nicht vorschlägt.
  if (!showing) extra.push(c);
  return { extraTags: norm(extra), hiddenTags: norm(hidden) };
}

/** Schlagwort entfernen: ein eigenes wird gestrichen, ein vorgeschlagenes wird als „entfernt“ vermerkt. */
export function removeTagEdit(edits: TagEdits, suggested: readonly string[], tag: string): TagEdits {
  const id = identity(tag);
  const extra = (edits.extraTags ?? []).filter((t) => identity(t) !== id);
  const hidden = [...(edits.hiddenTags ?? [])];
  if (suggested.some((t) => identity(t) === id) && !hidden.some((t) => identity(t) === id)) hidden.push(canonicalTag(tag) ?? tag);
  return { extraTags: norm(extra), hiddenTags: norm(hidden) };
}

/** Tippen im Formular: ist das Schlagwort gesetzt, wird es entfernt, sonst hinzugefügt. */
export function toggleTagEdit(edits: TagEdits, suggested: readonly string[], current: readonly string[], tag: string): TagEdits {
  const id = identity(tag);
  return current.some((t) => identity(t) === id) ? removeTagEdit(edits, suggested, tag) : addTagEdit(edits, suggested, tag);
}
