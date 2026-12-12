/**
 * Text in die Zwischenablage kopieren. Zuerst die moderne Schnittstelle (braucht https und eine Berührung durch den Nutzer),
 * sonst der Umweg über ein unsichtbares Textfeld (ältere iOS-Versionen). `false`: Kopieren war nicht möglich.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {
    console.warn("Zwischenablage nicht verfügbar, Ersatzweg", e);
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) {
    console.warn("Kopieren fehlgeschlagen", e);
    return false;
  }
}
