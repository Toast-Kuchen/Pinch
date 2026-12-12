# Änderungsprotokoll

## 2.4.0 – 12.12.2026 – KI-Import: Rezepte als JSON einfügen, Anweisung für die KI per Knopf kopieren

Wunsch: Eine KI soll ein Rezept von einem Link (oder aus einem Foto oder PDF, auch Handschrift) lesen und in einem Format liefern, das sich ohne Upload einfügen lässt. Die Anweisung für die KI soll aus der App heraus kopierbar sein, nicht als Datei.

- **JSON im Feld „Rezepttext“:** Die App erkennt schema.org/Recipe als JSON, auch als Codeblock oder mit Text davor und danach (typisch für KI-Antworten). Möglich sind ein Rezept, eine Liste mit mehreren Rezepten, `@graph`, `ItemList` oder ein Umschlag-Objekt; fehlt der Typ, genügen `recipeIngredient` oder `recipeInstructions`. Gewöhnlicher Text läuft wie vorher.
- **Mehrere Rezepte:** Eine Liste zeigt Titel, Zahl der Zutaten und Schritte und eine Duplikatwarnung. Jedes Rezept wird einzeln geprüft und gespeichert (danach in der Liste abgehakt, „Abbrechen“ speichert nichts, „Fertig“ führt zur Sammlung).
- **Zutatengruppen und Abschnitte:** Ein Zutateneintrag ohne Menge mit Doppelpunkt („Für den Teig:“) wird eine Gruppe; `HowToSection` wird die Gruppe der Schritte. Hinweise hinter dem Gedankenstrich werden Hinweise („3 Eier - Größe M“). Link und Autor kommen aus `url` und `author`.
- **Knopf „Anweisung für die KI kopieren“** auf der Import-Seite mit drei Schritten (kopieren, in die KI einfügen und Link/Foto/PDF dazugeben, Antwort oben einfügen). „Anweisung ansehen“ zeigt den Text zum Markieren, falls das Kopieren nicht klappt. Ersatzweg für die Zwischenablage über ein verstecktes Textfeld. Die Anweisung verlangt wortgetreue Wiedergabe, nichts zu erfinden und Unklares in der Beschreibung zu vermerken.
- **Warnung:** Jedes Rezept aus JSON trägt den Hinweis, es mit der Quelle zu vergleichen (eine KI kann Angaben verändern oder weglassen).
- **Datenschutz:** Pinch sendet nichts an die KI, die Anweisung wird nur kopiert. Bild-Links im JSON werden nicht abgerufen.
- **Quelle-Link läuft nicht mehr aus dem Bild (Rückmeldung vom iPhone):** Ohne Quellentitel zeigt die Rezeptansicht den Domainnamen („beispielblog.de“) als Linktext, das Ziel bleibt die volle Adresse; lange Adressen brechen an beliebiger Stelle um (auch bei „Bildquelle“). Neu: `linkLabel` (`src/shared/text.ts`, mit Test).
- Teststand: Typprüfung, 242 Tests (23 neu, darunter: das Beispiel in der Anweisung wird von der Auswertung gelesen), Build, Browsertest in Chrome mit der gebauten App (Kopieren in die Zwischenablage, Einzelrezept im Codeblock mit Gruppen, Liste mit drei Rezepten und Duplikat, Speichern aus der Liste, Abbrechen, kaputtes JSON, JSON ohne Rezept, gewöhnlicher Text unverändert, Ersatzweg ohne Zwischenablage-Schnittstelle, keine Fremdanfragen außer der erlaubten Bildsuche, keine Konsolenfehler). **Nicht geprüft:** iPhone/Safari (besonders das Kopieren und das Einfügen langer Texte), echte Antworten verschiedener KIs (ob sie die Anweisung genau befolgen, zeigt erst der Gebrauch).

## 2.3.4 – 12.12.2026 – Backblog-PDF mit zwei Spalten und Teilrezepten sauber einlesen

Rückmeldung vom iPhone: Das PDF „Vollkornkörnerbrötchen“ (Ausdruck einer Backblog-Seite, 3 Seiten, ohne Textebene) wurde falsch zugeordnet: Tabelle und Schritte zeilenweise vermischt („384 g Wasser 110% 10:32 U…“), „9,8g“ als Menge 9 mit Namen „,8g …“, Schritte als Zutaten, Titel = Kopfzeile des Browsers, Foto- und Logorauschen in der Beschreibung.

- **Spalten:** Die Texterkennung liest Seiten mit Tabelle links und Schritten rechts jetzt spaltenweise (`src/shared/layout.ts`), Tabellenzeilen bleiben zusammen. Zeichensalat aus Fotos, Logo und QR-Code wird entfernt, ohne echte Wörter zu verlieren. Einspaltige Seiten laufen unverändert.
- **Teilrezepte:** „ROGGENSAUERTEIG“, „VORTEIG“, „QUELLSTÜCK“, „HAUPTTEIG“ werden Abschnitte, sowohl bei den Zutaten als auch bei den Schritten (Nummerierung je Teil). Zutatenübersicht und Planungsbeispiel werden nicht doppelt übernommen; aus der Übersicht kommen Stückzahl (9) und Gesamtzeit (15 Std. 28 Min.).
- **Titel und Beschreibung:** Titel aus der Kopfzeile des Ausdrucks („Vollkornkörnerbrötchen“), nicht aus der ersten Zeile; Kopf- und Fußzeilen, Urheberhinweis und „Abgerufen am“ entfallen; die Beschreibung beginnt mit dem Untertitel und enthält keine Logo- und Datumszeilen. Die Kürzung erfolgt an einer Satzgrenze (900 statt hartem Schnitt bei 600 Zeichen).
- **Mengen:** „9,8g“ (Zahl mit Komma und angehängter Einheit) wird als 9,8 g gelesen. Temperatur und Prozent am Zeilenende („Wasser 50°C 17%“) werden zu Hinweis „50 °C“, die Prozentangabe entfällt. „gesamter Vorteig 20°C“ bleibt Zutat ohne Menge. Ein Hinweis in Klammern über zwei Zeilen („Roggenschrot (grob) (zum“ / „Bestreuen)“) wird wieder zusammengesetzt.
- **Meldung:** Zeilen mit Zahl, aber ohne Einheit in Teilrezepten werden in der Vorschau gemeldet (meist wurde das „g“ als Ziffer gelesen).
- Grenzen: Lesefehler der Texterkennung bleiben möglich und müssen in der Vorschau geprüft werden (im Beispiel „9,89“ statt „9,8 g“ beim Anstellgut; die Meldung weist darauf hin). Die Mengenanzeige rundet nahe Brüche („0,98“ erscheint als „1“, „9,89“ als „9 ⅞“); gespeichert wird der genaue Wert, solange das Feld nicht von Hand geändert wird.
- Teststand: Typprüfung, 219 Tests (26 neu: Spalten, Rauschen, Tabellen, Mengen, Teilrezepte, Warnung), Build, Browsertests in Chrome: das echte Vollkornbrötchen-PDF (Titel, 9 Stück, 20 Zutaten in 4 Abschnitten mit Menge, Einheit und Temperatur, 29 Schritte mit Abschnitt, keine Konsolenfehler), das Pesto-PDF unverändert, Rezeptkarte, Foto, PDF, Scan, Abgleich, Bilder und Start online und offline unverändert grün. **Nicht geprüft:** iPhone/Safari, andere Blogs mit anderem Layout.

## 2.3.3 – 12.12.2026 – Beschreibungsfeld größer

- Das Feld „Beschreibung“ im Rezeptformular (und in der Übersetzung) zeigt jetzt 7 statt 2 bzw. 3 Zeilen. Importierte Rezepte bringen oft längere Texte mit (Hinweise, Zubehör, Nährwerte), die vorher nur über Scrollen im kleinen Feld lesbar waren. Weiter vergrößerbar per Ziehen.

## 2.3.2 – 12.12.2026 – Rezeptkarte in Webseiten erkennen, Handschrift und Bildseiten ehrlich melden

Rückmeldung vom iPhone: Bei einem PDF von einem Foodblog (23 Seiten) wurde der Inhalt gut gelesen, aber falsch zugeordnet (Fließtext als Zutaten, Kommentare als Schritte, Titel „Der Foodblog für“, 500 Portionen). Ein handgeschriebenes Rezept wurde gar nicht erkannt.

- **Rezeptkarte:** Die Auswertung sucht in langem Webseiten-Text die eigentliche Rezeptkarte. Sie beginnt bei der ersten Zutatenüberschrift, auf die mindestens zwei Zutatenzeilen mit Menge folgen. Eine Überschrift wie „Zutaten für Pesto Rosso“ über Fließtext in der Einleitung zählt nicht. Sie endet bei „Nährwerte“, „Was meinst du?“, Kommentaren oder der Fußzeile; alles danach wird ignoriert. Schlichte Rezepttexte ohne Ballast laufen wie bisher.
- **Titel:** aus der Brotkrumenzeile („Startseite / Rezepte / Beilagen / Titel“) oder, ohne sie, aus der Zeile über „5 Bewertungen“ / „Rezept ausdrucken“ (ein kurzer, klein beginnender Umbruch wird angehängt). Bewertungs- und Druckzeilen („Sterne anklicken“, „Display bleibt an“) fallen weg.
- **Portionen und Zeiten:** Eine Kopfzeile mit Werten darunter („ZUBEREITUNG  ZEIT GESAMT  PORTIONEN“ über „15 Minuten  15 Minuten  6 Portionen“) wird zugeordnet. „Für 500 g Pasta“ ist keine Portionszahl mehr.
- **Zutaten und Schritte:** „200 g Tomaten - Abtropfgewicht“ und „150 ml Olivenöl - von guter, mild-fruchtiger Qualität“ werden am Gedankenstrich in Zutat und Hinweis getrennt (vorher blieb der Hinweis im Namen oder wurde am Komma zerrissen). Nummerierte „HINWEIS“-Blöcke zwischen den Schritten sind keine Schritte mehr, sondern Notizen in der Beschreibung, ebenso Zubehörzeilen („Du benötigst einen Multi-Zerkleinerer“) und die Nährwerte („Nährwerte pro Portion: …“). Zeilen in Großbuchstaben ohne Menge sind Gruppen („FÜR DEN TEIG“).
- **Bildseiten im PDF:** Seiten ohne Textebene werden weiter per Texterkennung gelesen, aber nur noch übernommen, wenn der Text brauchbar ist (`ocrUsable`, Sicherheit mindestens 40; gemessen: Druckschrift 92–95, Fotos 25–32). Fotoseiten werden übersprungen und mit Nummer gemeldet („Seiten 3, 5 und 7 enthielten nur Bilder ohne lesbaren Text und wurden übersprungen“). Vorher landete Zeichensalat im Text, der Zutatenzeilen vortäuschte („4 N A“) und die Kartenerkennung irreführte. Zutatenzeilen zählen jetzt nur noch mit Einheit oder einem Wort ab drei Buchstaben.
- **Handschrift:** Die Texterkennung im Gerät liest nur Gedrucktes (Sicherheit bei Handschrift 25 %). Statt Zeichensalat ins Textfeld zu schreiben, meldet die App jetzt: „Auf dem Foto konnte kein Text erkannt werden … Das sieht nach Handschrift aus …“.
- **Mengenfeld:** auf schmalen Bildschirmen etwas breiter, „50–60“ wird nicht mehr abgeschnitten.
- Grenzen: Handschrift bleibt unlesbar (Weg: abtippen, KI abschreiben lassen oder die Textfunktion „Text scannen“ des iPhones in der Tastatur). In manchen PDFs wird eine Ligatur („ft“) als Anführungszeichen gelesen (statt „oft“ steht dann ein Anführungszeichen im Text), das liegt an der Schrift im PDF. Ein PDF mit mehreren Rezepten ergibt weiter einen Entwurf. Die Kategorie aus der Brotkrumenzeile wird nicht übernommen.
- Teststand: Typprüfung, 193 Tests (15 neu: Rezeptkarte, Randfälle, Zeichensalat, Hinweise am Gedankenstrich, Qualitätsprüfung), Build, Browsertests in Chrome: das echte Foodblog-PDF (23 Seiten, 3 Fotoseiten: Titel, 6 Portionen, 9 Zutaten mit Menge, Einheit und Hinweis, 6 Schritte, Hinweise und Nährwerte in der Beschreibung), ein erfundenes Blog-PDF mit Fotoseiten, Karte und Kommentaren, das Handschrift-Foto (klare Meldung, Textfeld leer), gedrucktes Foto weiter lesbar; die bisherigen Browsertests (Foto, PDF, Abgleich, Bilder, Start) online und offline unverändert grün. **Nicht geprüft:** iPhone/Safari, weitere Blogs und Rezeptportale (die Erkennung ist auf typische Karten ausgelegt, andere Layouts können abweichen).

## 2.3.1 – 12.12.2026 – PDF wird vollständig gelesen

Rückmeldung vom iPhone: Ein PDF mit 23 Seiten wurde nur bis Seite 10 gelesen. Die Seitenlimits (10 mit Textebene, 4 bei Scans) sind entfernt, **jedes PDF wird jetzt vollständig gelesen**.

- **Alle Seiten:** Das PDF wird Seite für Seite gelesen. Hat eine Seite eine Textebene, wird sie direkt gelesen; hat sie keine (Scan, eingefügtes Bild), wird genau diese Seite gezeichnet und per Texterkennung gelesen. So bleiben auch PDFs aus Text- und Bildseiten vollständig. Vorher entschied die erste Prüfung über die ganze Datei.
- **Fortschritt und Abbrechen:** Das Fortschrittsfenster nennt die Seite („Seite 7 von 23“) und zeigt den Anteil der ganzen Datei; Abbrechen wirkt zwischen und innerhalb der Seiten. Der Hinweis nach dem Einlesen nennt, wie viele Seiten gelesen wurden und wie viele davon per Texterkennung. Kann eine einzelne Seite nicht gelesen werden, steht ihre Nummer im Hinweis, die übrigen Seiten bleiben erhalten.
- **Speicher:** Ein Texterkennungs-Worker für das ganze PDF (statt je Seite neu), nach 8 erkannten Seiten wird er neu gestartet; Seiten und Zeichenflächen werden nach jeder Seite freigegeben (`src/lib/ocr.ts`: neu `createReader()`, `readImage` bleibt für einzelne Fotos).
- **Symbolzeichen:** PDFs von Webseiten bringen in der Textebene Zeichen aus Icon-Schriften mit (im Textfeld als Kästchen sichtbar). Sie werden beim Einlesen entfernt, ebenso unsichtbare Leerzeichen (`cleanScanText`). Grad- und andere Zeichen (°, ℃) bleiben.
- Hinweis: Ein ganzes Kochbuch- oder Blog-PDF mit vielen Rezepten wird als **ein** Text übernommen und ergibt beim Auswerten **einen** Rezeptentwurf. Mehrere Rezepte brauchen mehrere Importe (Text zurechtschneiden).
- Teststand: Typprüfung, 178 Tests (neu: Symbolzeichen), Build, Browsertest in Chrome: PDF mit 23 Seiten (Textebene, jede Seite gefunden, keine Symbolzeichen), Scan-PDF mit 12 Seiten (alle erkannt), gemischtes PDF (Text, Bild, Text), Abbrechen mitten im langen Scan, kaputte Datei; auch offline; die bisherigen Browsertests unverändert grün. **Nicht geprüft:** iPhone/Safari (Dauer und Speicher bei vielen Scanseiten, hier erst ab 12 Seiten getestet), PDFs mit vielen Seiten und Spalten.

## 2.3.0 – 12.12.2026 – Foto- und PDF-Import

Rezepte lassen sich jetzt aus einem Foto oder einem PDF übernehmen. Die Texterkennung läuft komplett im Gerät (wie im Schwesterprojekt TripBase), nichts wird hochgeladen, auch offline.

- **Import-Seite:** Zwei neue Knöpfe „Foto einlesen“ und „PDF einlesen“. Der erkannte Text erscheint im Textfeld und wird dort geprüft und bei Bedarf korrigiert; dann wie bisher „Text auswerten“ → Vorschau mit Duplikatwarnung. Mehrere Seiten lassen sich nacheinander einlesen, der Text wird unten angehängt. Nach einer Texterkennung warnt die Vorschau vor Lesefehlern (Mengen, Einheiten, Zahlen prüfen). Als Quelle wird „Foto“ bzw. „PDF“ gespeichert.
- **Foto:** Vor dem Lesen ein Fenster zum **Drehen und Zuschneiden** (Rahmen mit Finger oder Maus ziehen, links/rechts drehen, „Automatisch“ sucht den Schriftbereich, „Ganzes Bild“). Die Aufbereitung stellt schiefe Seiten gerade, gleicht Schatten und Verlauf aus, streckt den Kontrast, schärft nach und prüft die Ausrichtung (quer liegende oder auf dem Kopf stehende Seiten werden gedreht gelesen). Hinweise bei unscharfen oder schwer lesbaren Fotos. Fortschrittsfenster mit **Abbrechen**.
- **PDF:** Hat das PDF eine Textebene, wird sie direkt gelesen (schnell, fehlerfrei; Zeilen und Absätze aus den Positionen, in 2.3.0 höchstens 10 Seiten, seit 2.3.1 alle). Bei Scans (reinen Bild-PDFs) werden die Seiten gezeichnet und per Texterkennung gelesen (in 2.3.0 höchstens 4 Seiten, seit 2.3.1 alle). Kaputte PDF-Dateien ergeben eine verständliche Meldung.
- **Technik:** Tesseract.js 7.0.0 (deutsch, nur LSTM; Kern mit und ohne SIMD) und pdf.js 6.5.438 (Legacy-Build für ältere Safari-Versionen) sind als Entwicklungsabhängigkeiten fest eingetragen. `scripts/vendor.mjs` kopiert die Dateien nach `public/vendor/` (nicht eingecheckt, läuft vor `npm run dev` und `npm run build`). Der Service Worker legt sie in den Precache (zusammen jetzt ca. 9,5 MB; die Erkennungsdaten kommen mit der ersten Installation der App). Tesseract bekommt nur lokale Pfade (`vendorUrl()` mit `BASE_URL`), es wird nichts von einem CDN geladen. Der Worker wird nach jedem Lauf beendet (spart Speicher auf dem iPhone).
- Neu: `src/shared/imgprep.ts` (reine Bildfunktionen, 11 Tests), `src/shared/pdftext.ts` (Zeilenaufbau aus PDF-Textteilen und Textbereinigung, 8 Tests), `src/lib/ocr.ts`, `src/lib/pdf.ts`, `src/components/CropSheet.tsx`, `src/components/BusyDialog.tsx`, `scripts/vendor.mjs`. Datenmodell unverändert (`SourceKind` kannte „photo“ und „pdf“ schon).
- Grenzen: nur deutsche Sprachdaten (englische Rezepte werden meist brauchbar gelesen, Sonderzeichen schlechter), Handschrift wird kaum erkannt, bei PDFs mit Spalten werden die Spalten zeilenweise gelesen (dann Text einfügen oder Foto mit Ausschnitt nehmen).
- Teststand: Typprüfung, 177 Tests, Build, Browsertest in Chrome (erfundene Seiten mit gedruckter Schrift: schräges Foto mit Rand und Helligkeitsverlauf, quer liegende Seite, zweites Foto angehängt, PDF mit Textebene, Scan-PDF, kaputte PDF-Datei, Zuschneiden und Lesen abbrechen, Ziehen am Rahmen; auch **offline** mit aktivem Service Worker und ohne Netz; keine Fremdanfragen, keine Konsolenfehler) sowie die bisherigen Browsertests. **Nicht geprüft:** iPhone/Safari (Speicherbedarf bei großen Kamerafotos, Dauer, Dateiauswahl), echte Rezeptfotos aus Büchern (Schriftarten, Spalten, Handschrift), die Auslieferung der `.gz`-Sprachdatei durch GitHub Pages (Tesseract erkennt gzip selbst, auch wenn ein Server die Datei schon entpackt).

## 2.2.0 – 12.12.2026 – Abgleich per Datei

Zwei Telefone lassen sich jetzt über eine Datei abgleichen, ohne dass etwas still überschrieben wird.

- **Neue Sicherungsdatei** (Format-Version 2): pro Dokument alle aktuellen Versionen mit Änderungsverlauf (Revisionskette), Löschvermerke und Bilder. Der Dateiname nennt das Gerät (`rezepte-iphone-2026-12-12.json`). Dateien der Version 1 lassen sich weiter einlesen (es werden nur fehlende Rezepte ergänzt).
- **Datei einlesen** (Mehr → „Datei einlesen“, Seite `#/abgleich`): Zuerst eine Vorschau, geschrieben wird erst nach „Übernehmen“. Gruppen: *Neu* (ergänzen), *Geändert* (die Datei setzt die lokale Fassung fort), *Auf beiden Geräten unterschiedlich geändert* (beide Fassungen bleiben, die Unterschiede werden benannt, Entscheidung danach in der Konfliktansicht), *In der Datei gelöscht* (nur mit Haken, Vorauswahl aus), *Hier gelöscht, dort weiter bearbeitet* (Wiederherstellen), *Neue Übersetzungen*. Rezepte, die hier gleich oder neuer sind, bleiben unberührt; in der Datei gelöschte, hier aber später geänderte Rezepte bleiben erhalten.
- Eine Konfliktlösung von einem Gerät kommt auf dem anderen als Fortsetzung an (kein neuer Konflikt). Gleicher Inhalt mit anderem Verlauf wird ohne Rückfrage zusammengeführt.
- **Kategorien** mit gleichem Namen werden zusammengeführt; die kleinere ID gilt auf beiden Geräten, damit sich die Geräte einigen.
- **Einkaufsliste:** wird nicht abgeglichen. Auf Wunsch (Haken, Vorauswahl aus) werden fehlende Einträge der Datei ergänzt, z. B. nach einer Wiederherstellung.
- Neu: `src/shared/syncplan.ts` (Vergleich der Änderungsverläufe, reine Funktion), `src/db/transfer.ts` (Export, Vorschau, Übernahme), `src/pages/FileSync.tsx`, `test/transfer.test.ts` (17 Tests mit zwei Datenbanken: neu, Fortsetzung, hier neuer, Konflikt samt Rückweg, gleicher Inhalt, Löschen mit Bild und Übersetzung, Wiederherstellen, Übersetzung, Kategorien, Einkaufsliste, alte Datei, drei Geräte), `src/shared/syncplan.test.ts` (17 Tests). Entfernt: die alte Einlesefunktion `importExport` in `src/lib/backup.ts`.
- Datenmodell unverändert (`SCHEMA_VERSION` bleibt 1). Grenzen: Entfernte Übersetzungen und Bilder werden nicht abgeglichen (nichts wird ohne Nachfrage gelöscht). Die Vorschau erkennt gleiche Rezepte nur über ihre ID; dasselbe Rezept, das auf zwei Geräten getrennt angelegt wurde, erscheint doppelt.
- Teststand: Typprüfung, 158 Tests, Build, Browsertest in Chrome mit zwei getrennten Geräten (neu, aktualisieren, Konflikt entscheiden und zurückspielen, Löschung nur nach Haken, alte Datei, kaputte Datei, fremde Datei, keine Fremdanfragen). **Nicht geprüft:** iPhone/Safari (Dateiauswahl, Bilder einlesen auf iOS), größere Sammlungen.

## 2.1.0 – 12.12.2026 – Ein Bild zu jedem Rezept, Menüs aufgeräumt

- **Standardbild:** Jedes Rezept zeigt ein Bild. Hat es noch kein Foto, erscheint ein farbiges Standardbild mit dem Anfangsbuchstaben (Farbe stabil aus dem Rezeptnamen), in der Liste und auf der Rezeptseite.
- **Bild vorschlagen** (Verfahren wie das Titelbild in TripBase): Die App sucht passende frei lizenzierte Fotos bei Wikimedia Commons, der Nutzer wählt eines aus. Das Foto wird auf dem Gerät gespeichert, Urheber, Lizenz und Quellenlink werden mitgespeichert und auf der Rezeptseite angezeigt. Dafür geht nur der Suchbegriff (standardmäßig der Rezeptname) direkt vom Gerät an Wikimedia, ohne eigenen Server, ohne Cookies und ohne Referrer. Ohne Netz gibt es einen Hinweis; „Foto aufnehmen“ und „Aus Fotos wählen“ gehen weiter.
- Nach dem Speichern eines neuen Rezepts ohne Bild (von Hand oder aus dem Import) öffnet sich die Auswahl einmal von selbst (nur mit Netz, „Schließen“ überspringt). Rezepte ohne Foto bieten die drei Wege (Vorschlag, Kamera, Fotos) direkt auf der Rezeptseite an. Auch das Formular hat jetzt „Bild vorschlagen“.
- Aufgeräumt: Der Reiter „Mehr“ heißt jetzt auch auf der Seite „Mehr“ (vorher „Einstellungen“). Die Rubrik „Konflikte“ erscheint nur noch, wenn es Konflikte gibt. Der Gerätename erklärt sich nicht mehr über Konflikte. „Kategorien und Einführung“ statt „Kategorien und Hilfe“. Die Fehlerbehebung wiederholt die Version nicht mehr. Die Willkommensseite erklärt die Bilder.
- Entfernt: `log.txt` (Rest eines Test-Servers, versehentlich im Repo), jetzt in `.gitignore`.
- Neu: `src/lib/wikimedia.ts`, `src/lib/placeholder.ts`, `src/lib/imagePrompt.ts`, `src/pages/ImagePicker.tsx`, `test/images.test.ts` (11 Tests). Datenmodell unverändert (`ImageSource` kannte `search` und die Felder für Urheber und Lizenz schon).
- Teststand: Typprüfung, 124 Tests, Build, Browsertest in Chrome mit nachgebildetem Wikimedia (Auswahl nach dem Anlegen, eigener Suchbegriff, Auswahl über den Knopf, Standardbild in Liste und Ansicht, offline, Bildquelle sichtbar, Formular). **Nicht geprüft:** die echte Wikimedia-Schnittstelle (aus der Cloud-Umgebung nicht erreichbar; Aufbau der Anfrage wie in TripBase), iPhone/Safari.

## 2.0.1 – 12.12.2026 – Start auf dem iPhone absichern

Auf einem iPhone blieb die Seite bei „Rezepte werden geöffnet …“ stehen (Version 1.0.0 auf GitHub Pages). Die Ursache ist noch nicht bestätigt: Safari lässt IndexedDB-Anfragen mancherorts ohne Fehlermeldung hängen. Diese Version macht den Hänger sichtbar und versucht, ihn abzufangen.

- Startschritte werden mitgeführt („Speicher aufwecken“, „Datenbank öffnen“, „Geräte-Kennung lesen“, „Einstellungen lesen“, „Rezepte laden“). Bei einem Fehler nennt die Fehlerseite den Schritt.
- Dauert der Start länger als 6 Sekunden, zeigt der Startbildschirm den hängenden Schritt, eine Selbstprüfung des Gerätespeichers (IndexedDB öffnen, Text, Bytes und Blob speichern, jeweils ohne PouchDB), Umgebungsangaben (Version, Tab oder installiert, Service Worker, Browser) und einen Knopf „Neu laden“.
- Nach 12 Sekunden lädt die Seite einmal automatisch neu (einmal pro Sitzung; der Merker wird nach erfolgreichem Start gelöscht).
- Vor dem Öffnen der Datenbank wird kurz eine unwichtige Datenbank (`pinch-warmup`) geöffnet (höchstens 2,5 Sekunden Wartezeit), ein bekannter Kniff gegen die hängende erste Anfrage unter iOS.
- Neu: `src/lib/startup.ts`, `src/pages/Splash.tsx`, `test/startup.test.ts` (6 Tests).
- Teststand: Typprüfung, 113 Tests, Build, Browsertest in Chrome mit künstlich hängender IndexedDB (nur eine Datenbank, alle Datenbanken, nur beim ersten Laden) und künstlich scheiterndem Blob-Schreiben. Echtes iPhone/Safari nicht geprüft; ob der Hänger damit behoben ist, ist offen.

## 2.0.0 – 12.12.2026 – Ohne Server

Pinch braucht keinen Server mehr. Alle Daten liegen auf dem Gerät.

- Entfernt: Synchronisation mit CouchDB (`src/db/sync.ts`), Server-API (`src/lib/api.ts`), Anmeldung, Abschnitte „Synchronisation“ und „Server und Sicherung“ in den Einstellungen, Sync-Punkt und Hinweisleisten (Offline, „Nicht angemeldet“), Bildsuche (`ImageSearchSheet.tsx`), Bilder von Webseiten übernehmen, automatische Übersetzung, Server-Import (Foto, PDF, Webseite).
- Import: nur noch „Text einfügen“ (läuft komplett im Gerät). Webseiten gehen per Copy and paste. Foto und PDF kommen später direkt im Gerät wieder.
- Übersetzung: nur noch von Hand (Vorlage aus dem Original).
- Texte: Willkommensseite, Einstellungen, Leer-Hinweise, Lösch- und Konflikttexte ohne Server und Synchronisation. Die Einstellungen beginnen mit „Sicherung“.
- „Lokale Kopie zurücksetzen“ heißt jetzt „Alle Daten auf diesem Gerät löschen“ und warnt, dass nur eine Sicherungsdatei die Daten zurückholt (es gibt keine Kopie auf einem Server mehr).
- Datenmodell unverändert (`SCHEMA_VERSION` bleibt 1), Datenbank `rezepte` und Dateiformat der Sicherung unverändert: bestehende Daten und Sicherungen funktionieren weiter.
- Tests: Datentests laufen gegen PouchDB im Arbeitsspeicher statt gegen einen CouchDB-Ersatz. `test/sync.test.ts` wurde zu `test/conflicts.test.ts` (Abgleich zweier Datenbanken direkt, Konfliktbehandlung, Historie mit `new_edits:false`). `tools/testcouch.mjs`, `express` und `pouchdb-server` entfallen (269 Pakete weniger).
- Teststand: Typprüfung, 107 Tests, Build, Browsertest in Chrome (siehe README). iPhone/Safari nicht geprüft.

## 1.0.0 – 11.12.2026 – Übernahme ins Repo, lauffähig unter GitHub Pages

- Quellcode aus dem Programmpaket vom 25.11.2026 (Frontend und gemeinsame Bibliothek) als Ein-Paket-Projekt übernommen: `src/`, `src/shared/`, `public/`, `test/`.
- Server, Docker, Skripte, Konfiguration und PDF-Dokumentation des früheren Pakets sind nicht Teil dieses Repos.
- Pfad `/Pinch/` für GitHub Pages (Vite-`base`, Manifest, Service Worker). Vorher zeigte die Seite nur eine weiße Seite, weil Quellversion und Build-Ausgabe vermischt im Hauptordner lagen.
- Build und Veröffentlichung per GitHub Actions (`.github/workflows/pages.yml`).
- Seite zum Heimserver-Zertifikat entfernt (gibt es ohne Server nicht mehr).
- Test `conflicts.test.ts`: Typ angepasst, damit die Typprüfung auch die Tests umfasst.
- Entfernt: `server.mjs` (Testumgebung mit fest eingetragenen Zugangsdaten), doppelte Dateien („(2)“ bis „(8)“), eingecheckte Build-Ausgabe.
- Teststand: Typprüfung, 108 Tests, Build, Browsertest in Chrome (siehe README). iPhone/Safari nicht geprüft.
