// Copy text and report success only after the browser accepts the write.
export async function copyText(text, fallbackEl = null) {
  const value = String(text ?? "");
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch { /* fall through to the legacy path */ }
  }
  // Legacy fallback: copy from the visible field, or a temporary textarea when none is given.
  // Elements outside a modal dialog are inert, so a hidden body textarea reports success without copying.
  let area = fallbackEl;
  if (!area) {
    area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.append(area);
  }
  const active = document.activeElement;
  const temporary = !fallbackEl;
  if ("value" in area && typeof area.select === "function") { area.focus?.(); area.select(); }
  else {
    const range = document.createRange();
    range.selectNodeContents(area);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  if (temporary) {
    area.remove();
    if (active && typeof active.focus === "function" && active.isConnected) active.focus({ preventScroll: true });
  }
  return ok;
}
