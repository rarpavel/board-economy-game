/**
 * Copies `text` from a tap. The Clipboard API first; Android's WebView (the app, messengers' browsers) refuses it, so
 * then the old command copies what is selected in `field`, which holds the same text and stays selected for the
 * player's own «Copy» when that fails too.
 */
export async function copyText(text: string, field: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No API (an insecure page) or no permission: the selection below.
  }
  if (field === null) return false;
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
