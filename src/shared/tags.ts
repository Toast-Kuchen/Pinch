/**
 * Automatische Schlagworte: werden aus Titel, Zutaten, Schritten und Zeiten eines Rezepts BERECHNET
 * und nirgends gespeichert. Sie ändern sich mit dem Rezept (und mit besseren Regeln in neuen Versionen)
 * und erzeugen deshalb keine Datenänderung und keine Konflikte beim Abgleich zwischen Geräten.
 *
 * Höchstens {@link MAX_TAGS} je Rezept, in dieser Reihenfolge der Wichtigkeit:
 *   Gerichtsart (bis 2), Zubereitung (bis 2), Aufwand (1), Ernährung (1).
 *
 * Alles sind einfache Regeln auf deutschen Wörtern, keine KI. Sie liegen bewusst nahe beieinander in
 * Tabellen, damit sich Regeln leicht ergänzen lassen. Hinweis: Reguläre Ausdrücke ohne Lookbehind,
 * weil ältere Safari-Versionen ihn nicht kennen.
 */
import type { CategoryDoc, RecipeDoc } from "./model.js";
import { normalizeText, tokenize } from "./text.js";

export const MAX_TAGS = 6;

export interface TagInput {
  title: string;
  description?: string;
  notes?: string;
  ingredients: { name: string; note?: string }[];
  steps: { text: string }[];
  times?: { prepMinutes?: number | null; cookMinutes?: number | null; restMinutes?: number | null; totalMinutes?: number | null };
}

// ---------------------------------------------------------------- Gerichtsart

/** Reihenfolge = Wichtigkeit. Das Muster prüft ein normalisiertes Titelwort (Kompositum: das letzte Glied entscheidet). */
const DISH_RULES: [tag: string, re: RegExp][] = [
  ["Beilage", /(reibekuchen|kartoffelpuffer|puffer|puree|knodel|klosse|kroketten|pommes|bratkartoffeln|rosti)$/],
  ["Brötchen", /(brotchen|semmeln?|schrippen?|laugenstangen?)$/],
  ["Brot", /(brot|brote|baguette|ciabatta|focaccia|pumpernickel|laib)$/],
  // Eis vor Dessert (und vor Kuchen/Soße): "Joghurteis" ist Eis. "Reis" und "Milchreis" enden zwar auf "eis", sind aber keins.
  ["Eis", /(eiscreme|eistorte|eiskuchen|eiskonfekt|eisbombe|eisbecher|eiskugeln?|gelato|sorbets?|granita|semifreddo)$|(^|[^r])eis$/],
  ["Dessert", /(dessert|nachtisch|nachspeise|susspeise|quarkspeise|gotterspeise|pudding|mousse|tiramisu|panna|cotta|parfait|trifle|flan|brulee|zabaglione|kaltschale|kompott|grutze|schmarrn|waffeln?|pfannkuchen|eierkuchen|crepes?|pancakes?|palatschinken|milchreis|griessbrei|griesbrei)$/],
  ["Flammkuchen", /flammkuchen$/],
  ["Pizza", /(pizza|pizzen|calzone)$/],
  ["Quiche", /(quiche|quiches)$/],
  ["Kuchen", /(kuchen|torte|torten|tarte|tartes|muffins?|cupcakes?|brownies?|cake|gugelhupf|strudel|biskuitrolle|stollen)$/],
  ["Gebäck", /(geback|croissants?|plunder|brezeln?|hornchen|teilchen|schnecken?|berliner|krapfen|donuts?|zopf|hefezopf)$/],
  ["Kekse", /(platzchen|kekse?|cookies?|makronen|lebkuchen|spekulatius|kipferl)$/],
  ["Suppe", /(suppen?|eintopf|chowder|ramen|borschtsch)$/],
  ["Salat", /salate?$/],
  ["Pasta", /(nudeln?|pasta|spaghetti|lasagne|gnocchi|tortellini|ravioli|penne|tagliatelle|maultaschen|spatzle|makkaroni|cannelloni|fusilli|rigatoni|carbonara|bolognese)$/],
  ["Reisgericht", /(risotto|paella|pilaw|pilau|reispfanne|reisgericht|reis|biryani|sushi)$/],
  ["Auflauf", /(auflauf|auflaufe|gratin)$/],
  ["Curry", /curry$/],
  ["Burger", /burger$/],
  ["Sandwich", /(sandwich|wrap|wraps|toast|panini|bagel)$/],
  ["Frühstück", /(musli|granola|porridge|oats|haferbrei)$/],
  ["Aufstrich", /(aufstrich|streichcreme)$/],
  ["Dip", /(dip|dips|hummus|humus|guacamole|tzatziki)$/],
  ["Soße", /(sosse|sossen|sauce|saucen|pesto|dressing|marinade|ketchup|chutney|salsa|remoulade|mayonnaise|vinaigrette|bechamel)$/],
  ["Eingemachtes", /(marmelade|konfiture|gelee|relish|sauerkraut|kimchi|pickles?)$/],
  ["Getränk", /(smoothie|saft|limonade|punsch|shake|cocktail|likor|gluhwein|tee|kaffee)$/],
  ["Fleischgericht", /(braten|schnitzel|steak|gulasch|frikadellen?|bouletten|rouladen?|ragout|haxe|geschnetzeltes|bratwurst)$/],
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
 * Ausdrücklich genannte Gerichtsart in der BESCHREIBUNG: ein einziges Wort genügt und kommt vor die Titeltreffer
 * ("Ein einfaches Zitronencreme-Dessert"). Bewusst nur für Wörter, die ein Rezept selbst als Art benennen; für alle
 * anderen Gerichtsarten gilt weiter die Dreimal-Regel unten ("Dazu passt Salat" soll keinen Salat ergeben).
 */
const DESCRIPTION_CUES: [tag: string, re: RegExp][] = [
  ["Dessert", /(dessert|nachtisch|nachspeise)(s|e|n)?$/],
];

function dishTags(input: TagInput): string[] {
  const titleWords = tokenize(input.title);
  const cut = titleWords.findIndex((w, i) => i > 0 && TITLE_BREAK.has(w));
  const core = cut > 0 ? titleWords.slice(0, cut) : titleWords;
  const sweet = input.ingredients.some((ing) => SWEET.test(normalizeText(ing.name)));
  const dessertRank = DISH_RULES.findIndex(([tag]) => tag === "Dessert");
  // Je Wort zählt nur die erste passende Regel ("Pfannkuchen" ist Dessert, nicht auch Kuchen).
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
  if (cued.length > 0) return [...new Set([...cued, ...tags])].slice(0, 2);
  if (tags.length > 0) return tags.slice(0, 2);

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

// ---------------------------------------------------------------- Zubereitung

/** Reihenfolge = Wichtigkeit (besondere Verfahren vor dem allgemeinen "Backofen"). Prüft den normalisierten Text. */
const METHOD_RULES: [tag: string, re: RegExp][] = [
  ["Sauerteig", /\b(sauerteig\w*|anstellgut\w*|roggenanstell\w*)\b/],
  ["Grillen", /\b(grill\w*|holzkohle\w*|barbecue|bbq)\b/],
  ["Schmoren", /\b(schmor\w*|brater|bratentopf|dutch oven)\b/],
  ["Frittieren", /\b(frittier\w*|fritteuse|friteuse|heissluftfritteuse|airfryer)\b/],
  ["Slow Cooker", /\b(slow cooker|schongarer|crock ?pot)\b/],
  ["Schnellkochtopf", /\b(schnellkochtopf|dampfkochtopf|instant pot|multikocher)\b/],
  ["Thermomix", /\b(thermomix|mixtopf|tm ?[3456])\b/],
  ["Einkochen", /\b(einkoch\w*|einmach\w*|einwecken|eingeweckt|weckglas\w*|sterilisier\w*)\b/],
  ["Fermentieren", /\b(fermentier\w*|milchsauer\w*)\b/],
  ["Hefeteig", /\b(hefeteig|trockenhefe|frischhefe|backhefe|hefe|hefewurfel)\b/],
  ["Backofen", /\b(backofen|ofen|vorheiz\w*|backblech\w*|backform\w*|kastenform\w*|springform\w*|ober unterhitze|umluft|backpapier|backstein\w*)\b/],
];

function methodTags(input: TagInput): string[] {
  const text = normalizeText([input.title, input.description ?? "", ...input.steps.map((s) => s.text), ...input.ingredients.map((i) => i.name)].join(" "));
  const found: string[] = [];
  for (const [tag, re] of METHOD_RULES) if (re.test(text)) found.push(tag);
  return found.slice(0, 2);
}

// ---------------------------------------------------------------- Aufwand

function totalMinutes(t: TagInput["times"]): number {
  if (!t) return 0;
  return t.totalMinutes && t.totalMinutes > 0 ? t.totalMinutes : (t.prepMinutes ?? 0) + (t.cookMinutes ?? 0) + (t.restMinutes ?? 0);
}

const OVERNIGHT = /\b(uber nacht|ubernacht|nachtgare|am vorabend|am vortag|uber nacht im kuhlschrank)\b/;

function effortTag(input: TagInput): string | null {
  const total = totalMinutes(input.times);
  const rest = input.times?.restMinutes ?? 0;
  const text = normalizeText([input.description ?? "", ...input.steps.map((s) => s.text)].join(" "));
  if (rest >= 480 || total >= 720 || OVERNIGHT.test(text)) return "Über Nacht";
  const nIng = input.ingredients.length;
  const nSteps = input.steps.length;
  if (nSteps >= 25 || nIng >= 18) return "Aufwendig";
  if (total > 0 && total <= 30) return "Schnell";
  if (nIng > 0 && nSteps > 0 && nIng <= 7 && nSteps <= 6) return "Einfach";
  return null;
}

// ---------------------------------------------------------------- Ernährung

type Kind = "meat" | "fish" | "dairy" | "egg" | "honey" | "stock" | null;

const PLANT_MARK = /(ersatz|vegan|pflanzlich|pflanzen|kokos|hafer|soja|mandel|reis|nuss|cashew|lupin|erbsen|dinkel|hanf|sesam|sonnenblume|kakao|shea|apfel|erdnuss|haselnuss)/;
const MEAT = /^(fleisch\w*|\w*fleisch|\w*wurst|wurstchen|schinken\w*|speck\w*|salami|chorizo|bacon|pancetta|guanciale|prosciutto|mortadella|hahnchen\w*|huhn\w*|huhner\w*|pute|puten\w*|gans|ganse\w*|ente|enten\w*|rind|rinds|rinder\w*|kalb\w*|schwein\w*|lamm\w*|hammel\w*|leber\w*|steak\w*|gulasch|mett|\w*hack|schnitzel|keule\w*|knochen\w*|schmalz|gelatine|blattgelatine|aspik|sulze)$/;
const FISH = /^(lachs\w*|fisch\w*|thunfisch\w*|forelle\w*|kabeljau\w*|dorsch\w*|garnele\w*|shrimp\w*|scampi|krabbe\w*|muschel\w*|tintenfisch\w*|kalmar\w*|sardelle\w*|sardine\w*|anchovis|anchovi\w*|hering\w*|matjes\w*|zander\w*|scholle\w*|seelachs\w*|hummer\w*|auster\w*|kaviar|surimi|worcester\w*)$/;
const DAIRY = /^(milch\w*|\w*milch|sahne\w*|\w*sahne|butter|butter\w+|\w*kase|kase\w*|quark|joghurt|jogurt|yoghurt|skyr|schmand|mascarpone|mozzarella|parmesan|parmigiano|pecorino|gouda|emmentaler|cheddar|ricotta|feta|halloumi|gorgonzola|camembert|brie|kefir|molke|ghee|rahm|sauerrahm|schlagrahm|fraiche|laktose\w*|vollmilch\w*)$/;
const EGG = /^(ei|eier|eier\w*|eigelb\w*|eiweiss\w*|eiklar|vollei|huhnerei\w*|mayonnaise|mayo|aioli|remoulade)$/;
const STOCK = /^(bruhe|bouillon|fond|bruhwurfel|bruhpulver)$/;
const FRUIT_FLESH = /(frucht|kokos|tomaten|kurbis|zitronen|orangen|mango|avocado|apfel|birnen|melonen|beeren)fleisch$/;

/** `name` = normalisierter Zutatenname (nur der Name, nie die Anmerkung: "(für den Apfelkuchen)" darf nichts entschärfen). */
function kindOf(token: string, name: string): Kind {
  if (FRUIT_FLESH.test(token)) return null;
  if (/^huhnerei/.test(token) || EGG.test(token)) return "egg";
  if (token === "butterschmalz") return "dairy";
  if (/^(erdnussbutter|mandelbutter|nussbutter|kakaobutter|sheabutter|kokosbutter|apfelbutter|sesambutter|cashewbutter)$/.test(token)) return null;
  if (MEAT.test(token)) return "meat";
  if (FISH.test(token)) return "fish";
  if (DAIRY.test(token)) return PLANT_MARK.test(name) ? null : "dairy";
  if (token === "honig" || token.startsWith("honig")) return "honey";
  if (STOCK.test(token)) return "stock";
  return null;
}

function dietTag(input: TagInput): string | null {
  if (input.ingredients.length < 3) return null;
  let meat = false, dairyEgg = false, honey = false, stock = false;
  for (const ing of input.ingredients) {
    const name = normalizeText(ing.name);
    if (/(ersatz|vegan|pflanzlich)/.test(name)) continue; // "Eiersatz", "vegane Butter" usw.
    for (const tok of tokenize(ing.name)) {
      const k = kindOf(tok, name);
      if (k === "meat" || k === "fish") meat = true;
      else if (k === "dairy" || k === "egg") dairyEgg = true;
      else if (k === "honey") honey = true;
      else if (k === "stock" && !/\b(gemuse|pilz|vegetarisch)\w*/.test(name)) stock = true;
    }
  }
  // Fleisch/Fisch: keine Aussage. Unbestimmte Brühe: keine Aussage, weil nicht erkennbar.
  if (meat || stock) return null;
  return dairyEgg || honey ? "vegetarisch" : "vegan";
}

/** Folgt aus dem Schlagwort (links) auch das rechte? ("vegan" ist auch "vegetarisch", "Eis" ist auch "Dessert") */
export const TAG_IMPLIES: Record<string, string[]> = { vegan: ["vegetarisch"], Eis: ["Dessert"] };

export function expandTags(tags: readonly string[]): string[] {
  const out = new Set(tags);
  for (const t of tags) for (const i of TAG_IMPLIES[t] ?? []) out.add(i);
  return [...out];
}

// ---------------------------------------------------------------- Zusammenbau

/** Berechnete Schlagworte (ohne alte Kategorien), höchstens {@link MAX_TAGS}. */
export function deriveTags(input: TagInput): string[] {
  const out: string[] = [];
  const push = (t: string | null) => { if (t && !out.includes(t)) out.push(t); };
  dishTags(input).forEach(push);
  methodTags(input).forEach(push);
  push(effortTag(input));
  push(dietTag(input));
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

const tagKey = (t: string): string => normalizeText(t);

/**
 * Vorgeschlagene Schlagworte ohne Eingriffe des Nutzers: zuerst die alten, von Hand vergebenen Kategorien
 * (bleiben in den Daten unverändert und zählen als Schlagworte), dann die berechneten. Doppelte (ohne Groß-/Kleinschreibung) entfallen.
 */
export function suggestedTags(r: TagSource, categories: readonly CategoryDoc[] = []): string[] {
  const byId = new Map(categories.map((c) => [c._id, c.name]));
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (t: string | undefined) => {
    const name = (t ?? "").trim();
    const key = tagKey(name);
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push(name);
  };
  for (const id of r.categoryIds ?? []) add(byId.get(id));
  deriveTags(tagInputOf(r)).forEach(add);
  return out;
}

/** Eingriffe anwenden: eigene Schlagworte zuerst, danach die vorgeschlagenen ohne die entfernten; ohne Doppelte. */
export function applyTagEdits(suggested: readonly string[], edits: TagEdits): string[] {
  const hidden = new Set((edits.hiddenTags ?? []).map(tagKey));
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (t: string) => {
    const key = tagKey(t);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(t);
  };
  (edits.extraTags ?? []).forEach(add);
  for (const t of suggested) if (!hidden.has(tagKey(t))) add(t);
  return out;
}

/** Alle Schlagworte eines Rezepts: vorgeschlagene (alte Kategorien, berechnete) mit den Eingriffen des Nutzers. */
export function recipeTags(r: TagSource & TagEdits, categories: readonly CategoryDoc[] = []): string[] {
  return applyTagEdits(suggestedTags(r, categories), r);
}

export const MAX_TAG_LENGTH = 30;
export const MAX_EXTRA_TAGS = 20;

/** Bereinigter Name aus einer Eingabe: ohne „#“, einfache Leerzeichen, höchstens {@link MAX_TAG_LENGTH} Zeichen; bekannte Schreibweise bleibt erhalten ("dessert" → "Dessert"). */
export function cleanTagName(raw: string, known: readonly string[] = []): string {
  const t = raw.replace(/^[#\s]+/, "").replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH).trim();
  if (!t) return "";
  const k = tagKey(t);
  return known.find((x) => tagKey(x) === k) ?? t;
}

const norm = (list: string[]): string[] | undefined => (list.length > 0 ? list : undefined);

/**
 * Schlagwort hinzufügen. Ein vorher entfernter Vorschlag wird zurückgeholt; ist das Wort schon da, ändert sich nichts.
 * Rückgabe: die neuen Eingriffe (leere Listen fehlen, damit unberührte Rezepte unverändert bleiben).
 */
export function addTagEdit(edits: TagEdits, suggested: readonly string[], tag: string): TagEdits {
  const key = tagKey(tag);
  const hidden = (edits.hiddenTags ?? []).filter((t) => tagKey(t) !== key);
  const extra = [...(edits.extraTags ?? [])];
  const showing = suggested.some((t) => tagKey(t) === key) || extra.some((t) => tagKey(t) === key);
  // Zurückgeholt (Vorschlag steht wieder da) oder schon vorhanden: nichts weiter. Sonst als eigenes Schlagwort anhängen,
  // auch wenn die Automatik es gerade nicht mehr vorschlägt.
  if (key && !showing && extra.length < MAX_EXTRA_TAGS) extra.push(tag);
  return { extraTags: norm(extra), hiddenTags: norm(hidden) };
}

/** Eingabetext (mehrere Schlagworte mit Komma oder Semikolon getrennt) hinzufügen. */
export function addTagsFromText(edits: TagEdits, suggested: readonly string[], text: string, known: readonly string[] = []): TagEdits {
  let cur: TagEdits = { extraTags: edits.extraTags, hiddenTags: edits.hiddenTags };
  for (const part of text.split(/[,;]+/)) {
    const name = cleanTagName(part, known);
    if (name) cur = addTagEdit(cur, suggested, name);
  }
  return cur;
}

/** Schlagwort entfernen: ein eigenes wird gestrichen, ein vorgeschlagenes wird als „entfernt“ vermerkt. */
export function removeTagEdit(edits: TagEdits, suggested: readonly string[], tag: string): TagEdits {
  const key = tagKey(tag);
  const extra = (edits.extraTags ?? []).filter((t) => tagKey(t) !== key);
  const hidden = [...(edits.hiddenTags ?? [])];
  if (suggested.some((t) => tagKey(t) === key) && !hidden.some((t) => tagKey(t) === key)) hidden.push(tag);
  return { extraTags: norm(extra), hiddenTags: norm(hidden) };
}

/** Vorgeschlagene Schlagworte, die der Nutzer entfernt hat (zum Zurückholen im Formular). */
export function removedTags(suggested: readonly string[], edits: TagEdits): string[] {
  const hidden = new Set((edits.hiddenTags ?? []).map(tagKey));
  return suggested.filter((t) => hidden.has(tagKey(t)));
}

/** Alle Namen, die die Automatik vergeben kann (für Vorschläge beim Eintippen). */
export const KNOWN_TAGS: readonly string[] = [
  ...new Set([...DISH_RULES.map(([t]) => t), ...METHOD_RULES.map(([t]) => t), "Über Nacht", "Aufwendig", "Schnell", "Einfach", "vegan", "vegetarisch"]),
];

/** Häufigkeit aller Schlagworte (mit Folgerung: "vegan" zählt auch für "vegetarisch"), häufigste zuerst. */
export function tagCounts(lists: Iterable<readonly string[]>): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const tags of lists) for (const t of expandTags(tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "de"));
}
