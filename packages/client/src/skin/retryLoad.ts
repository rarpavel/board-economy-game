/**
 * Network audit r6 M1 (spec §25 З355): a skin pack that failed to load (the network went at the start of the match,
 * past the retries of fetchRetrying) is asked for again: when the browser is back online, or after a pause while it
 * says it is online. A few times only; a pack that is missing or does not verify is not retried (it resolves null).
 */
export const SKIN_RETRY_MS: readonly number[] = [3_000, 10_000, 30_000, 60_000];

export interface RetryHost {
  readonly navigator: { readonly onLine: boolean };
  addEventListener(type: 'online', cb: () => void): void;
  removeEventListener(type: 'online', cb: () => void): void;
  setTimeout(cb: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Calls `again` once for attempt `attempt` (0-based) unless the retries are used up; returns the cancel. */
export function retrySkinLoad(
  attempt: number,
  again: () => void,
  host: RetryHost = window as unknown as RetryHost,
): () => void {
  const delay = SKIN_RETRY_MS[attempt];
  if (delay === undefined) return () => undefined;
  let done = false;
  const fire = (): void => {
    if (done) return;
    done = true;
    cancel();
    again();
  };
  const timer = host.setTimeout(() => {
    // Still offline: wait for the browser to say it is back.
    if (!host.navigator.onLine) return;
    fire();
  }, delay);
  host.addEventListener('online', fire);
  function cancel(): void {
    host.clearTimeout(timer);
    host.removeEventListener('online', fire);
  }
  return () => {
    done = true;
    cancel();
  };
}
