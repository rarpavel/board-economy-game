/**
 * Scenario audit r2 group 6 H-1 (spec §25 З110): a device whose account was deleted or moved elsewhere showed the
 * usual hub, said «Немає зв'язку» in «Профіль», and «Грати» quietly made a new guest that collected the progress.
 * Now a session the server once confirmed and then no longer knows (401) sends this device back to the first-launch
 * steps, which say why, instead of a silent new guest. Checked on launch and whenever the page shows again; a join
 * that meets the 401 asks here before it makes a new guest.
 * A token the server never confirmed (a test token) keeps the old path. A memory-only dev server that restarts forgets
 * its guests, so there a confirmed guest also starts over with the note; production keeps sessions in the database.
 */
import { forgetAge } from '../push/ask.ts';
import { onSessionGone } from '../net/guest.ts';
import { MOVED_KEY, sessionState } from '../net/sessionMoved.ts';
import { forgetOnboarded } from '../onboarding/state.ts';
import { forgetPush } from '../push/worker.ts';
import { ENDPOINT, TOKENS } from './endpoint.ts';
import { deviceStorage, tabStorage } from './storage.ts';

/** The stored session was answered by the server at least once (device storage, every tab). */
export const SEEN_KEY = 'rollisle.sessionSeen';
/** The note for the first-launch steps after a reload: this device was signed out elsewhere. */
export const SIGNED_OUT_KEY = 'rollisle.signedOut';
/**
 * З330: this device chose to start over (signed out, deleted the account, its session went elsewhere). The next age
 * step ends a session the browser's cookie may still hold instead of taking it back; cleared once a sign-in passes.
 */
export const LEFT_KEY = 'rollisle.leftSession';
/** A page shown again asks at most this often. */
export const CHECK_EVERY_MS = 30_000;

export function sessionSeen(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

function markSeen(storage: Pick<Storage, 'setItem'>): void {
  try {
    storage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: the old path (a quiet new guest) stays.
  }
}

/** This browser forgets its session and starts over from the first-launch steps; the note (if any) says why there. */
export async function startOver(
  reason: 'moved' | 'signedOut' | null,
  reload: () => void = () => location.reload(),
): Promise<void> {
  // First, as it may take a moment: from the cleared token to the reload nothing waits, or a tap would make a guest.
  await forgetPush();
  await TOKENS.clear();
  try {
    deviceStorage().removeItem(SEEN_KEY);
    deviceStorage().setItem(LEFT_KEY, '1');
  } catch {
    // Nothing kept.
  }
  forgetOnboarded(deviceStorage());
  if (reason !== null) {
    try {
      tabStorage().setItem(reason === 'moved' ? MOVED_KEY : SIGNED_OUT_KEY, '1');
    } catch {
      // Storage blocked: start over without the note.
    }
  }
  reload();
}

/** Whether this device started over since its last sign-in (З330). */
export function leftSession(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(LEFT_KEY) !== null;
  } catch {
    return false;
  }
}

/** A sign-in passed: a cookie session is this player's again. */
export function forgetLeft(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(LEFT_KEY);
  } catch {
    // Nothing kept.
  }
}

/** An account signed in here with no age step (З1030): what the device kept about an earlier player goes. */
export function forgetEarlierPlayer(storage: Pick<Storage, 'removeItem'>): void {
  forgetAge(storage);
  forgetLeft(storage);
}

/** Whether `startOver('signedOut')` left its note before the reload. */
export function readSignedOut(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(SIGNED_OUT_KEY) !== null;
  } catch {
    return false;
  }
}

/** Reads and clears the note left by `startOver('signedOut')`. */
export function takeSignedOut(storage: Pick<Storage, 'getItem' | 'removeItem'>): boolean {
  try {
    const out = storage.getItem(SIGNED_OUT_KEY) !== null;
    storage.removeItem(SIGNED_OUT_KEY);
    return out;
  } catch {
    return false;
  }
}

let asking: Promise<boolean> | null = null;

/** Asks once whether the stored session still exists; true when it was gone and this device starts over. */
export function checkSession(
  fetchFn: typeof fetch = fetch,
  reload: () => void = () => location.reload(),
): Promise<boolean> {
  asking ??= (async () => {
    const token = await TOKENS.get();
    if (token === null) return false;
    const state = await sessionState(ENDPOINT, token, fetchFn);
    // A token replaced meanwhile (a sign-in) says nothing about the current one.
    if ((await TOKENS.get()) !== token) return false;
    if (state === 'ok') markSeen(deviceStorage());
    if (state !== 'gone' || !sessionSeen(deviceStorage())) return false;
    await startOver('signedOut', reload);
    return true;
  })().finally(() => {
    asking = null;
  });
  return asking;
}

/** Checks now and whenever the page shows again (at most every `CHECK_EVERY_MS`); a join's 401 asks too. */
export function watchSession(now: () => number = Date.now): () => void {
  let last = now();
  void checkSession();
  const onShow = (): void => {
    if (document.visibilityState !== 'visible' || now() - last < CHECK_EVERY_MS) return;
    last = now();
    void checkSession();
  };
  document.addEventListener('visibilitychange', onShow);
  const off = onSessionGone(() => checkSession());
  return () => {
    document.removeEventListener('visibilitychange', onShow);
    off();
  };
}
