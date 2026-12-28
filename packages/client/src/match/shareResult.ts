/**
 * How the result's picture leaves the game (spec §25 З590): the system's share menu where it takes a file, else a
 * download, and where neither works (the Android app's WebView and messengers' own browsers drop a download without a
 * word) the caller shows the picture on the screen instead. When the Android shell learns to share files, it only has
 * to answer `navigator.canShare`.
 */
import { isNativeApp } from '../app/nativeApp.ts';
import { isInAppBrowser } from '../onboarding/webview.ts';

export const PICTURE_NAME = 'rollisle.png';

/** `shared`: the menu took it; `cancelled`: the player closed the menu; `show`: only the screen is left. */
export type ShareOutcome = 'shared' | 'cancelled' | 'saved' | 'show';

/** Whether a click on a download link saves the file in this browser. */
export function canDownload(userAgent: string): boolean {
  if (isNativeApp(userAgent)) return !/\bAndroid\b/i.test(userAgent);
  return !isInAppBrowser(userAgent);
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  // Safari reads the file after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** `text` carries the link: some messengers drop a separate `url` when a file comes with it. */
export async function shareResult(
  picture: Blob,
  text: string,
  userAgent: string = navigator.userAgent,
): Promise<ShareOutcome> {
  const file = new File([picture], PICTURE_NAME, { type: 'image/png' });
  if (
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // The menu did not open (the tap was too long ago, a policy): the picture still goes out below.
    }
  }
  if (!canDownload(userAgent)) return 'show';
  download(file);
  return 'saved';
}
