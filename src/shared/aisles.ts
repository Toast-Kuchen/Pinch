/**
 * Einkaufsliste: Kategorien (Abteilungen im Laden) und die automatische Zuordnung von Zutaten.
 * Reine Funktionen ohne Seiteneffekte, offline nutzbar. Die Zuordnung wird nie gespeichert, sondern beim Anzeigen
 * berechnet (Regeln lassen sich später verbessern, ohne Daten anzufassen). Gespeichert werden nur Korrekturen
 * des Nutzers (siehe `aisleOverride`, nur auf dem Gerät).
 */
import { normalizeText, stem } from "./text.js";

/** Die Kategorien in der Reihenfolge der Einkaufsliste. */
export const AISLES = [
  "Obst & Gemüse",
  "Vorräte / Konserven & Grundnahrungsmittel",
  "Brot & Frühstück",
  "Backen",
  "Frisches Fleisch & Fisch",
  "Aufschnitt, Käse & Milchprodukte",
  "Haushalt",
  "Säfte",
  "Tiefkühlprodukte",
] as const;

export type Aisle = (typeof AISLES)[number];

/** Sammelgruppe für Einträge, die keiner Kategorie zugeordnet werden konnten (steht am Ende der Liste). */
export const OTHER_AISLE = "Sonstiges";

export function isAisle(x: unknown): x is Aisle {
  return typeof x === "string" && (AISLES as readonly string[]).includes(x);
}

/**
 * Begriffe je Kategorie, durch Leerzeichen getrennt (Umlaute und ß werden beim Laden normalisiert).
 * Gesucht wird wortweise: ganzes Wort oder gleicher Wortstamm (Plural), das Ende eines Kompositums
 * („Vollkornmehl“ endet auf „mehl“: im Deutschen bestimmt das letzte Glied, was etwas ist) oder bei Begriffen ab
 * 5 Zeichen der Wortanfang („Zitronenschale“ beginnt mit „Zitrone“). Ein vorangestelltes „=“ erlaubt nur das ganze
 * Wort (für kurze Begriffe, die sonst zu viel treffen). Ein genauerer Begriff gewinnt immer: „Kokosmilch“ steht
 * als ganzes Wort bei den Vorräten und schlägt damit das Wortende „milch“.
 */
const TERMS: Record<Aisle, string> = {
  "Obst & Gemüse": `
    gemüse salat rucola feldsalat endivie chicorée radicchio spinat mangold grünkohl rosenkohl weißkohl rotkohl
    spitzkohl wirsing kohl kohlrabi brokkoli blumenkohl romanesco möhre karotte mohrrübe rübe rübchen rote bete
    sellerie pastinake petersilienwurzel suppengrün fenchel lauch porree zwiebel schalotte knoblauch ingwer
    kartoffel süßkartoffel tomate gurke zucchini aubergine paprika paprikaschote peperoni chili chilischote
    jalapeño kürbis hokkaido butternut maiskolben zuckerschote zuckerschoten brechbohne prinzessbohne buschbohne
    stangenbohne pilz champignon steinpilz pfifferling shiitake austernpilz kräuterseitling egerling
    apfel birne banane orange zitrone limette mandarine clementine grapefruit pampelmuse ananas mango melone
    kiwi traube kirsche pflaume zwetschge pfirsich nektarine aprikose erdbeere himbeere heidelbeere blaubeere
    brombeere johannisbeere stachelbeere beere rhabarber feige granatapfel papaya avocado kokosnuss
    petersilie schnittlauch basilikum koriander dill minze pfefferminze thymian rosmarin salbei kerbel bärlauch
    kräuter zitronensaft limettensaft sprossen kresse radieschen rettich meerrettich spargel artischocke
    frühlingszwiebel lauchzwiebel weißkraut rotkraut spitzkraut choi
  `,
  "Vorräte / Konserven & Grundnahrungsmittel": `
    nudel pasta spaghetti penne fusilli farfalle tagliatelle fettuccine linguine rigatoni makkaroni maccheroni
    lasagneplatten cannelloni gnocchi reisnudeln glasnudeln eiernudeln udon soba ramen couscous bulgur quinoa
    hirse polenta grieß graupen gerste linsen kichererbsen bohne kidneybohne mais maiskörner reis milchreis
    risotto salz pfeffer gewürz gewürzmischung zimt muskat muskatnuss kardamom kurkuma curry kreuzkümmel kümmel
    koriandersamen paprikapulver edelsüß nelke piment anis fenchelsamen safran lorbeer oregano majoran
    bohnenkraut wacholder senfkörner chiliflocken pfefferkörner pulver ol olivenöl rapsöl sonnenblumenöl sesamöl
    kokosöl erdnussöl walnussöl leinöl kürbiskernöl pflanzenöl bratöl speiseöl traubenkernöl essig balsamico
    sauce soße sojasauce ketchup senf mayonnaise mayo remoulade pesto sambal harissa sriracha tabasco hoisin
    teriyaki worcester paste tomatenmark passata dressing brühe fond bouillon suppe eintopf kokosmilch kokoscreme
    kokosmus tahini mandelmus nussmus mus hummus oliven olive kapern cornichons gewürzgurke essiggurke
    sauerkraut sardellen anchovis sardine thunfisch püree schmalz schweineschmalz kokosfett palmin
    röstzwiebeln hefeflocken preiselbeeren tacoschalen cracker chips knödel klöße tortellini ravioli spätzle
    mirin zimtstange sternanis
  `,
  "Brot & Frühstück": `
    brot brötchen semmel toast toastbrot baguette ciabatta fladenbrot pita wrap tortilla naan brezel bagel
    croissant hefezopf zopf knäckebrot zwieback müsli haferflocken cornflakes granola porridge marmelade konfitüre gelee honig
    nutella nussnougatcreme brotaufstrich aufstrich erdnussbutter ahornsirup agavendicksaft kaffee espresso tee
    kräutertee grüntee schwarztee
  `,
  Backen: `
    mehl zucker puderzucker staubzucker hagelzucker vanille vanillezucker vanillinzucker vanilleschote
    vanilleextrakt vanillepaste backpulver natron hefe trockenhefe frischhefe backaroma aroma bittermandelaroma
    zitronenaroma rumaroma orangeat zitronat rosinen sultaninen korinthen cranberries datteln trockenfrüchte
    mandel mandelstifte mandelblättchen haselnuss walnuss cashew pistazie erdnuss pekannuss nuss kern pinienkerne
    sesam mohn leinsamen chiasamen kokosraspel kokosflocken schokolade kuvertüre schokostreusel schokotropfen
    kakao kakaopulver backkakao marzipan rohmasse nougat streusel zuckerguss gelatine agar tortenguss
    gelierzucker einmachzucker sahnesteif sahnefestiger lebensmittelfarbe stärke speisestärke maisstärke
    kartoffelstärke puddingpulver vanillepuddingpulver backoblaten oblaten keks löffelbiskuit biskuit amarettini
    kondensmilch paniermehl semmelbrösel rosenwasser orangenblütenwasser lebkuchengewürz spekulatiusgewürz
    zuckerrübensirup sirup flohsamen anstellgut sauerteig
  `,
  "Frisches Fleisch & Fisch": `
    fleisch hackfleisch =hack gehacktes hackepeter mett rinder schweine =rind =schwein =kalb kalbs =lamm hähnchen
    hühner hühnchen =huhn =hühnchen puten =pute =ente =gans truthahn =wild =reh hirsch =hase steak schnitzel
    kotelett filet bratwurst bockwurst currywurst wiener weißwurst speck speckwürfel bacon pancetta guanciale
    rippchen haxe eisbein leber niere zunge gulasch braten roulade kassler kasseler tatar lachs forelle kabeljau
    dorsch seelachs makrele hering rotbarsch zander scholle seezunge dorade wolfsbarsch garnele scampi krabbe
    hummer muschel tintenfisch calamari oktopus fisch wildschwein keule brust schenkel
  `,
  "Aufschnitt, Käse & Milchprodukte": `
    milch sahne schlagsahne schmand fraîche cremefraîche rahm joghurt jogurt quark skyr kefir frischkäse käse
    butter butterschmalz margarine =ei eier eigelb eiweiß eiklar pudding schinken salami wurst leberwurst
    mortadella lyoner fleischwurst aufschnitt bierschinken lachsschinken katenschinken prosciutto serrano
    parmaschinken chorizo mozzarella parmesan pecorino gruyère emmentaler edamer gouda cheddar feta halloumi
    ricotta mascarpone camembert brie gorgonzola tofu tempeh seitan haferdrink sojadrink mandeldrink reisdrink
    reismilch hafermilch sojamilch mandelmilch buttermilch hefeteig blätterteig pizzateig mürbeteig topfen obers schlagobers double
  `,
  Haushalt: `
    küchenpapier küchenrolle küchentuch backpapier alufolie aluminiumfolie frischhaltefolie gefrierbeutel
    müllbeutel müllsack spülmittel spülmaschinentabs tabs spülmaschinensalz schwamm spülschwamm toilettenpapier
    klopapier taschentücher serviette zahnstocher grillanzünder holzkohle streichhölzer kerze batterie
    waschmittel weichspüler seife handseife duschgel shampoo zahnpasta reiniger entkalker strohhalm
    einmalhandschuhe holzspieße muffinförmchen papierförmchen
  `,
  Säfte: `
    saft orangensaft apfelsaft multivitaminsaft traubensaft tomatensaft schorle limonade cola fanta sprite
    brause wasser mineralwasser sprudel tonic getränk eistee bier weizenbier wein weißwein rotwein sekt
    prosecco champagner wermut likör =rum wodka whisky =gin weinbrand brandy cognac amaretto portwein sherry marsala
    kirschwasser
  `,
  Tiefkühlprodukte: `
    pommes pommesfrites kroketten fischstäbchen eis eiswürfel speiseeis eiscreme sorbet pizza erbse
    wokgemüse rahmspinat
  `,
};

interface Term {
  /** normalisiert (ohne Umlaute) */
  t: string;
  /** Stamm des Begriffs */
  ts: string;
  /** nur ganzes Wort bzw. gleicher Stamm */
  exact: boolean;
  aisle: Aisle;
}

function norm(word: string): string {
  return normalizeText(word.replace(/-/g, ""));
}

const RULES: Term[] = [];
for (const aisle of AISLES) {
  for (const raw of TERMS[aisle].split(/\s+/).filter(Boolean)) {
    const exact = raw.startsWith("=");
    const t = norm(exact ? raw.slice(1) : raw);
    if (t) RULES.push({ t, ts: stem(t), exact, aisle });
  }
}

/** Begriffe, deren Wortende in diesen Wörtern keines ist („Reis“ ist kein „Eis“, „Schwein“ kein „Wein“). */
const NOT_TAIL: Record<string, readonly string[]> = { eis: ["reis", "weis", "speis"], wein: ["schwein"] };

/** Wörter, ab denen der Rest nichts mehr über die Zutat sagt („Reis oder Nudeln“, „Thunfisch in Öl“). */
const CUT = new Set(["oder", "ohne", "mit", "in", "fur", "zum", "zur", "nach", "von", "aus", "auf", "als", "bzw", "evtl", "ca", "etwa", "je", "pro"]);

/** Hinweise im Namen oder in der Notiz, die die Kategorie bestimmen, egal um welche Zutat es geht. */
const FROZEN = new Set(["tk", "gefroren", "gefrorene", "gefrorener"]);
const CANNED = new Set([
  "dose", "dosen", "konserve", "konserven", "glas", "abgetropft", "abgetropfte", "eingelegt", "eingelegte",
  "stuckige", "stuckig", "passierte", "passiert", "sonnengetrocknete", "edelsuss", "rosenscharf",
]);

/** Wie gut passt ein Begriff auf ein Wort? 4 = ganzes Wort/gleicher Stamm, 3 = Wortende, 2 = Wortanfang, 0 = nein. */
function level(r: Term, w: string, ws: string): 0 | 2 | 3 | 4 {
  if (w === r.t || ws === r.ts) return 4;
  if (r.exact) return 0;
  const blocked = NOT_TAIL[r.t];
  if (r.t.length >= 3 && !(blocked && blocked.some((b) => w.endsWith(b) || ws.endsWith(b)))) {
    if (w.length - r.t.length >= 3 && w.endsWith(r.t)) return 3;
    if (r.ts.length >= 3 && ws.length - r.ts.length >= 3 && ws.endsWith(r.ts)) return 3;
  }
  if (r.t.length >= 5 && w.startsWith(r.t)) return 2;
  return 0;
}

/**
 * Ordnet eine Zutat einer Kategorie zu. Gibt `null` zurück, wenn nichts passt (dann zeigt die Liste „Sonstiges“).
 * `note` ist die Notiz des Eintrags („tiefgekühlt“, „aus der Dose“) und fließt nur für diese Hinweise ein.
 */
export function aisleOf(name: string, note?: string): Aisle | null {
  const flags = normalizeText(`${name} ${note ?? ""}`).split(" ");
  // „tiefgekühlt“ und „TK“ gelten immer („Tiefkühlspinat“, „TK-Erbsen“)
  if (flags.some((f) => FROZEN.has(f) || f.startsWith("tiefkuhl") || f.startsWith("tiefgekuhlt"))) return "Tiefkühlprodukte";

  const words = norm(name.replace(/\bbio[- ]/gi, "")).split(" ").filter(Boolean);
  const cut = words.findIndex((w) => CUT.has(w));
  const used = cut > 0 ? words.slice(0, cut) : words;
  let bestLevel = 0;
  let bestPos = 0;
  let bestRule = 0;
  let found: Aisle | null = null;
  for (let pos = 0; pos < used.length; pos++) {
    const w = used[pos] ?? "";
    if (!w || /^\d/.test(w)) continue;
    const ws = stem(w);
    for (let i = 0; i < RULES.length; i++) {
      const r = RULES[i];
      if (!r) continue;
      const l = level(r, w, ws);
      if (!l) continue;
      if (found === null || l > bestLevel || (l === bestLevel && (pos < bestPos || (pos === bestPos && i < bestRule)))) {
        bestLevel = l;
        bestPos = pos;
        bestRule = i;
        found = r.aisle;
      }
    }
  }
  // „Dose“, „Glas“ u. Ä. machen aus fast allem einen Vorrat, außer aus Getränken und Haushaltswaren
  if (flags.some((f) => CANNED.has(f)) && found !== "Säfte" && found !== "Haushalt") return "Vorräte / Konserven & Grundnahrungsmittel";
  // „getrocknete Tomaten“, „getrocknete Pilze“: kein Frischgemüse
  if (found === "Obst & Gemüse" && flags.some((f) => f.startsWith("getrocknet"))) return "Vorräte / Konserven & Grundnahrungsmittel";
  // „grüne Bohnen“ sind Gemüse, „Bohnen“ allein (Dose) ein Vorrat
  if (found === "Vorräte / Konserven & Grundnahrungsmittel" && flags.some((f) => f === "grune" || f === "grunen") && words.some((w) => stem(w) === "bohn")) return "Obst & Gemüse";
  return found;
}

/** Schlüssel für Korrekturen des Nutzers: gleiche Zutat, gleiche Zuordnung („Zwiebeln“ = „Zwiebel“). */
export function aisleKey(name: string): string {
  return norm(name.replace(/\bbio[- ]/gi, "")).split(" ").filter(Boolean).map(stem).join(" ");
}

/** Korrekturen des Nutzers: Zutatenschlüssel → Kategorie. */
export type AisleMemory = Record<string, string>;

/** Kategorie eines Eintrags: Korrektur des Nutzers, sonst automatisch, sonst `null`. */
export function itemAisle(item: { name: string; note?: string }, memory: AisleMemory = {}): Aisle | null {
  const m = memory[aisleKey(item.name)];
  if (isAisle(m)) return m;
  if (m === OTHER_AISLE) return null; // bewusst unter „Sonstiges“ gestellt
  return aisleOf(item.name, item.note);
}

/** Teilt Einträge nach Kategorien auf, in der Reihenfolge der Liste; „Sonstiges“ zuletzt, leere Gruppen entfallen. */
export function groupByAisle<T extends { name: string; note?: string }>(items: readonly T[], memory: AisleMemory = {}): { aisle: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const a = itemAisle(it, memory) ?? OTHER_AISLE;
    const list = groups.get(a);
    if (list) list.push(it);
    else groups.set(a, [it]);
  }
  return [...AISLES, OTHER_AISLE].filter((a) => groups.has(a)).map((a) => ({ aisle: a, items: groups.get(a) ?? [] }));
}

/** Für Tests: alle Begriffe mit ihrer Kategorie. */
export function aisleTerms(): { term: string; aisle: Aisle }[] {
  return RULES.map((r) => ({ term: r.t, aisle: r.aisle }));
}
