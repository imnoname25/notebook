export async function copyPageUrl(url: string, dialog: HTMLElement | null) {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return;
    } catch {
      // Clipboard permission may be denied even in a secure context.
    }
  }
  const active = document.activeElement;
  const field = document.createElement("textarea");
  field.value = url;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  const currentDialog = dialog?.isConnected ? dialog : Array.from(document.querySelectorAll('[role="dialog"][data-state="open"]')).at(-1);
  (currentDialog ?? document.body).append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    field.setSelectionRange(0, url.length);
    if (!document.execCommand("copy")) throw new Error("COPY_FAILED");
  } finally {
    field.remove();
    if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
  }
}
