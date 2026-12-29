/**
 * When to show the push card on the results (issue 120 decisions 3, 7; UX v2 §4.1, D168): after a finished match
 * with a friend, once per device, only while the browser has not been asked yet, and never by itself for 13–17.
 * iPhone Safari outside the installed app has no web push: there the card explains how to install it instead.
 */
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Set when the card was shown: «Не зараз» never brings it back (only Settings turns push on then). */
export const ASKED_KEY = 'rl.pushAsked';
/**
 * The age step's answer on this device (onboarding): `adult`, or the month 13–17 ends (`YYYY-MM-01`, the same value
 * the sign-in sends, D191). Missing on devices that onboarded before it was kept, or that took a session by code.
 */
export const AGE_KEY = 'rl.minorUntil';

export function rememberAge(storage: Storage, minorUntil: string | null): void {
  try {
    storage.setItem(AGE_KEY, minorUntil ?? 'adult');
  } catch {
    // Without storage the card simply never shows by itself.
  }
}

/** An account signed in here without an age step (З1030): this device's older answer was not about that player. */
export function forgetAge(storage: Pick<globalThis.Storage, 'removeItem'>): void {
  try {
    storage.removeItem(AGE_KEY);
  } catch {
    // Nothing kept.
  }
}

/** True / false from this device's age step; null when unknown. */
export function localMinor(storage: Storage, now: Date): boolean | null {
  const v = storage.getItem(AGE_KEY);
  if (v === 'adult') return false;
  const m = v === null ? null : /^(\d{4})-(\d{2})-01$/.exec(v);
  if (m === null) return null;
  return now.getTime() < new Date(Number(m[1]), Number(m[2]) - 1, 1).getTime();
}

/** iPhone or iPad Safari not opened from the Home Screen (D168: web push only in the installed app). */
export function needsInstall(nav: Navigator, standalone: boolean): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    (nav.userAgent.includes('Macintosh') && nav.maxTouchPoints > 1);
  return ios && !standalone;
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

export interface AskInput {
  readonly storage: Storage;
  readonly now: Date;
  /** Web push works here (`pushSupported()`). */
  readonly supported: boolean;
  /** iPhone Safari outside the installed app. */
  readonly install: boolean;
  /** `Notification.permission`; null when the browser has no Notification. */
  readonly permission: NotificationPermission | null;
  /** A friend (a mutual one: the friends list) played this match. */
  readonly withFriend: boolean;
  /** From `GET /api/push/prefs`; null when it did not answer (then this device's age step decides). */
  readonly serverMinor: boolean | null;
}

/** `ask` = «Так» / «Не зараз»; `install` = the 2 steps for iPhone; null = no card. */
export function askKind(a: AskInput): 'ask' | 'install' | null {
  if (!a.withFriend || a.storage.getItem(ASKED_KEY) !== null) return null;
  const minor = a.serverMinor ?? localMinor(a.storage, a.now);
  if (minor !== false) return null;
  if (a.install) return 'install';
  return a.supported && a.permission === 'default' ? 'ask' : null;
}

export function markAsked(storage: Storage): void {
  try {
    storage.setItem(ASKED_KEY, '1');
  } catch {
    // Nothing to keep it in: the card may come back after another match with a friend.
  }
}
