/**
 * Scenario audit r1 group 3 H4: after «Перенести сесію» the old device was not told that its session moved; it kept a
 * working-looking hub that said «Немає зв'язку». Once a code is shown, this device asks the server whether its
 * session still exists (every few seconds and whenever the page shows again) until the code expires. When the code
 * was claimed elsewhere the session is gone (401): the device forgets it, starts over from the first-launch steps and
 * says why there.
 */

export const MOVED_KEY = 'rollisle.sessionMoved';
export const MOVED_POLL_MS = 5_000;

/** True when the server answers 401 for this token, i.e. the session no longer exists. Unknown reads as false. */
export async function sessionGone(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  return (await sessionState(endpoint, token, fetchFn)) === 'gone';
}

/** `ok` when the server knows this token, `gone` on 401, `unknown` on any other answer or no answer. */
export async function sessionState(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<'ok' | 'gone' | 'unknown'> {
  try {
    const res = await fetchFn(`${endpoint}/api/me/match`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok ? 'ok' : res.status === 401 ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Whether `watchTransfer` left its note before the reload. */
export function readSessionMoved(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(MOVED_KEY) !== null;
  } catch {
    return false;
  }
}

/** Reads and clears the note left by `watchTransfer` before the reload. */
export function takeSessionMoved(storage: Pick<Storage, 'getItem' | 'removeItem'>): boolean {
  try {
    const moved = storage.getItem(MOVED_KEY) !== null;
    storage.removeItem(MOVED_KEY);
    return moved;
  } catch {
    return false;
  }
}

export interface TransferWatch {
  readonly endpoint: string;
  readonly token: string;
  /** Until when the code can be claimed, epoch ms. */
  readonly expiresAt: number;
  /** Runs once when the session is found gone. */
  readonly onMoved: () => void;
  /** The token this device holds now: a 401 on an older token says nothing about the current one. */
  readonly currentToken?: () => Promise<string | null>;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

let stopCurrent: (() => void) | null = null;

/**
 * Watches one code at a time (a new code replaces the previous watch). Lives outside any screen, so leaving
 * Settings does not stop it. Returns a stop function.
 */
export function watchTransfer(w: TransferWatch): () => void {
  stopCurrent?.();
  const now = w.now ?? Date.now;
  let stopped = false;
  let asking = false;
  const check = async (): Promise<void> => {
    if (stopped || asking) return;
    // The code may have been claimed while this page slept: one last question after it expires, then stop.
    const last = now() > w.expiresAt;
    asking = true;
    const gone = await sessionGone(w.endpoint, w.token, w.fetchFn);
    const same = w.currentToken === undefined || (await w.currentToken()) === w.token;
    asking = false;
    if (stopped) return;
    if (gone || last || !same) stop();
    if (gone && same) w.onMoved();
  };
  const onShow = (): void => {
    if (document.visibilityState === 'visible') void check();
  };
  const id = setInterval(() => void check(), MOVED_POLL_MS);
  document.addEventListener('visibilitychange', onShow);
  function stop(): void {
    if (stopped) return;
    stopped = true;
    clearInterval(id);
    document.removeEventListener('visibilitychange', onShow);
    if (stopCurrent === stop) stopCurrent = null;
  }
  stopCurrent = stop;
  return stop;
}
