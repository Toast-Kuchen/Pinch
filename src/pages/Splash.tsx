import { useEffect, useState } from "react";
import { useApp } from "../db/store.js";
import { Icon } from "../components/index.js";
import {
  AUTO_RETRY_S, SLOW_START_S, autoRetryOnce, describeEnvironment, formatProbe, hasAutoRetried, runProbes, type ProbeResult,
} from "../lib/startup.js";

/** Startbildschirm. Dauert der Start zu lange, zeigt er den hängenden Schritt und eine Selbstprüfung. */
export function Splash() {
  const { startStep } = useApp();
  const [secs, setSecs] = useState(0);
  const [probes, setProbes] = useState<ProbeResult[] | null>(null);

  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const slow = secs >= SLOW_START_S;

  useEffect(() => {
    if (slow && probes === null) void runProbes().then(setProbes);
  }, [slow, probes]);

  useEffect(() => {
    if (secs === AUTO_RETRY_S) autoRetryOnce();
  }, [secs]);

  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash-logo" aria-hidden="true"><Icon name="book" size={48} /></div>
      <p>Rezepte werden geöffnet …</p>
      {slow && (
        <div className="splash-diag" data-testid="start-diagnose">
          <p><strong>Das dauert ungewöhnlich lang.</strong></p>
          <p>Hängt bei: {startStep || "Start"} (seit {secs} s)</p>
          {hasAutoRetried() && <p>Die Seite wurde schon einmal automatisch neu geladen.</p>}
          <p>Selbstprüfung des Gerätespeichers:</p>
          <ul>
            {probes === null ? <li>läuft …</li> : probes.map((p) => <li key={p.name}>{formatProbe(p)}</li>)}
          </ul>
          <ul className="muted">
            {describeEnvironment().map((l) => <li key={l}>{l}</li>)}
          </ul>
          <button className="btn primary" data-testid="start-neu-laden" onClick={() => location.reload()}>Neu laden</button>
        </div>
      )}
    </div>
  );
}
