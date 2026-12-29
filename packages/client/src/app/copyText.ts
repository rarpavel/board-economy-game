/**
 * Copies `text` from a tap. The Clipboard API first; Android's WebView (the app, messengers' browsers) refuses it, so
 * then the old command copies what is selected in `field`. A `field` on the screen holds the same text and stays
 * selected for the player's own «Copy» when that fails too; without one a field is there only while the text is copied.
 */
export async function copyText(text: string, field?: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No API (an insecure page) or no permission: the selection below.
  }
  return field == null ? copyUnseen(text) : copySelected(field);
}

function copySelected(field: HTMLTextAreaElement): boolean {
  field.focus({ preventScroll: true });
  field.select();
  // iOS Safari selects nothing in a read-only field with `select()` alone.
  field.setSelectionRange(0, field.value.length);
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

function copyUnseen(text: string): boolean {
  const before = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.setAttribute('aria-hidden', 'true');
  // On the screen, or the page scrolls to it; 16 px, or iOS zooms in.
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
  // Beside the pressed button: an open sheet or modal gives the focus back to itself from anywhere else.
  (before?.parentElement ?? document.body).append(field);
  try {
    return copySelected(field);
  } finally {
    field.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  }
}
