/**
 * «Твій хід» in the desktop shell (apps/desktop, ADR 0010; spec §25 З680). Electron shows no notice of a service worker
 * and never answers `getNotifications()`, so there the page shows a plain `Notification` itself. A shell without
 * notices says «denied» (Mac and Windows before 0.3.0) or has no `Notification` at all (Android).
 */
import { isNativeApp } from '../app/nativeApp.ts';
import { NOTICE_TITLE } from './notice.ts';

/** The window name apps/desktop/main.cjs takes as «bring the game to the front»: `focus()` leaves it minimized. */
const FRONT = 'rollisle-front';

export function appNotices(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    isNativeApp(navigator.userAgent) &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  );
}

let shown: Notification | null = null;

export function closeAppNotice(): void {
  shown?.close();
  shown = null;
}

export function showAppNotice(text: string, tag: string): void {
  closeAppNotice();
  // No icon: the system puts the app's own one.
  shown = new Notification(NOTICE_TITLE, { body: text, tag });
  shown.onclick = () => void window.open(location.href, FRONT);
}
