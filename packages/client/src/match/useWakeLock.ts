/**
 * Keep-awake during a match (spec «Зв'язок і фон», D173, З501): the phone's screen does not go dark while others
 * play. The browser lets the lock go by itself when the tab is hidden; it is asked for again when the tab is back.
 * Safari grants it only after a tap or a key on the page, and any browser may refuse or take it back (low battery),
 * so while it is not held the next tap asks again. Without the API nothing happens.
 */
import { useEffect } from 'react';

/** Events that count as a user's action for the browser; a tap on the board may give no `click`. */
const TAPS = ['pointerup', 'click', 'keydown'] as const;

/** Keeps the screen on until the returned stop is called. */
export function keepAwake(): () => void {
  // Older browsers and pages without HTTPS have no `wakeLock`, whatever the DOM types say.
  const api = (navigator as { readonly wakeLock?: WakeLock }).wakeLock;
  if (api === undefined) return () => {};
  let lock: WakeLockSentinel | null = null;
  let asking = false;
  let stopped = false;

  const letGo = (held: WakeLockSentinel): void => void held.release().catch(() => undefined);
  const ask = async (): Promise<void> => {
    if (stopped || asking || document.visibilityState !== 'visible') return;
    if (lock !== null && !lock.released) return;
    asking = true;
    try {
      const got = await api.request('screen');
      // The match ended while the browser was answering.
      if (stopped) letGo(got);
      else lock = got;
    } catch {
      // Refused: the next tap or the tab's return asks again.
    } finally {
      asking = false;
    }
  };
  const onEvent = (): void => void ask();

  document.addEventListener('visibilitychange', onEvent);
  for (const type of TAPS) document.addEventListener(type, onEvent, true);
  void ask();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onEvent);
    for (const type of TAPS) document.removeEventListener(type, onEvent, true);
    if (lock !== null) letGo(lock);
    lock = null;
  };
}

/** Keeps the screen on while `active`: the match runs and its results are not in yet. */
export function useWakeLock(active: boolean): void {
  useEffect(() => (active ? keepAwake() : undefined), [active]);
}
