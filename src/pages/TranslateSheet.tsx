import { useEffect, useMemo, useRef, useState } from "react";
import { autoTranslationParts, autoTranslationTexts, detectLanguage, type RecipeDoc, type TranslationDoc } from "@rezept/shared";
import { actions } from "../db/actions.js";
import { useApp } from "../db/store.js";
import { BusyDialog, Icon, Sheet, toast } from "../components/index.js";
import { langName } from "../lib/format.js";
import { TranslateError, myMemory, translateErrorText, translateTexts, translationCharacters } from "../lib/translate.js";
import { href } from "../lib/router.js";

const fmtNum = (n: number) => n.toLocaleString("de-DE");

/**
 * „Ins Deutsche übersetzen“: übersetzt das Rezept auf Tippen automatisch (Dienst MyMemory) und speichert das Ergebnis
 * als Übersetzung neben dem Original. Zusätzlich bleibt der Weg, nur eine Vorlage zum Selbstübersetzen anzulegen.
 */
export function TranslateSheet({ recipe, onClose, onCreated }: { recipe: RecipeDoc; onClose: () => void; onCreated: (t: TranslationDoc, how: "auto" | "manual") => void }) {
  const app = useApp();
  const email = app.prefs.translateEmail.trim();
  const provider = myMemory;
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      job.current?.abort();
    };
  }, []);

  const texts = useMemo(() => autoTranslationTexts(recipe), [recipe]);
  const chars = useMemo(() => translationCharacters(texts, provider), [texts, provider]);
  const limit = email ? provider.dailyChars.withEmail : provider.dailyChars.anonymous;
  const from = recipe.language && recipe.language !== "und" ? recipe.language : detectLanguage(texts.join(" "));

  const runAuto = async () => {
    setError(null);
    if (chars === 0) {
      setError("In diesem Rezept gibt es keinen Text zum Übersetzen.");
      return;
    }
    const ctrl = new AbortController();
    job.current = ctrl;
    setBusy(true);
    setProgress({ done: 0, total: 0 });
    try {
      const out = await translateTexts(texts, from, "de", {
        provider,
        email,
        signal: ctrl.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const parts = autoTranslationParts(recipe, out);
      const saved = await actions.saveTranslation(actions.newTranslation(recipe, "de", { ...parts, auto: true, provider: provider.id }));
      toast("Übersetzt. Bitte kurz prüfen – maschinelle Übersetzungen können Fehler enthalten.", "ok");
      onCreated(saved, "auto");
    } catch (e) {
      if (e instanceof TranslateError && e.kind === "cancelled") toast(translateErrorText(e), "ok");
      else setError(translateErrorText(e, { hasEmail: !!email, langName: langName(from) }));
    } finally {
      job.current = null;
      setBusy(false);
      setProgress(null);
    }
  };

  const runManual = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await actions.saveTranslation(actions.newTranslation(recipe, "de"));
      toast("Vorlage angelegt – bitte übersetzen.", "ok");
      onCreated(saved, "manual");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tooLong = chars > limit * 0.9;

  return (
    <>
      <Sheet title="Ins Deutsche übersetzen" onClose={busy ? () => job.current?.abort() : onClose}>
        <p>Die Übersetzung wird <strong>zusätzlich</strong> zum Original gespeichert. Das Original bleibt unverändert und jederzeit umschaltbar.</p>
        <p className="muted small" data-testid="translate-privacy">
          Zum Übersetzen schickt die App den Text dieses Rezepts (Titel, Beschreibung, Zutatennamen, Zubereitung, Notizen; etwa {fmtNum(chars)} Zeichen) an den
          Dienst {provider.name} ({provider.host}). Mengen, Bilder und alle anderen Rezepte bleiben auf dem Gerät. Gesendet wird erst, wenn du unten tippst.
        </p>
        <p className={tooLong ? "warn-text small" : "muted small"} data-testid="translate-limit">
          Tageslimit des Dienstes: etwa {fmtNum(limit)} Zeichen.
          {tooLong ? " Dieses Rezept ist dafür sehr lang – es kann sein, dass der Dienst vorher stoppt; dann wird nichts gespeichert." : ""}
          {!email && <> Mehr Zeichen gibt es mit einer E-Mail-Adresse unter <a href={href("einstellungen")} onClick={onClose}>Mehr</a>.</>}
        </p>
        {!online && <p className="banner warn small" role="status" data-testid="translate-offline">Du bist offline. Zum Übersetzen braucht die App eine Internetverbindung.</p>}
        {error && <p className="error-text" role="alert" data-testid="translate-error">{error}</p>}
        <div className="col">
          <button type="button" className="btn primary" disabled={busy || !online} onClick={() => void runAuto()} data-testid="translate-run">
            <Icon name="globe" size={18} /> Jetzt ins Deutsche übersetzen
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void runManual()} data-testid="translate-manual">
            Stattdessen Vorlage zum Selbstübersetzen anlegen
          </button>
        </div>
      </Sheet>
      {busy && progress && (
        <BusyDialog
          title="Übersetze …"
          text={progress.total > 0 ? `${progress.done} von ${progress.total} Abschnitten übersetzt` : "Verbindung zum Dienst …"}
          fraction={progress.total > 0 ? progress.done / progress.total : 0}
          onCancel={() => job.current?.abort()}
        />
      )}
    </>
  );
}
