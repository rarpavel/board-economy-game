/**
 * Network audit r1 H3: «Твоя партія ще триває» on the hub when this session still holds a seat in a match in play
 * (a closed tab, a restarted browser, another device). Asked on load and whenever the page shows again.
 * Network audit r2 N4: also when the network comes back, and again every `RETRY_MS` while the server gives no answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { askMyReturnPending, type MyReturn, UNREACHABLE } from '../net/myMatch.ts';
import { Button } from '../ui/index.ts';

export interface ReturnBannerProps {
  /** Rejoins the match by its id; the room knows the seat by session. */
  readonly onReturn: (matchId: string) => void;
  readonly busy: boolean;
  /** Network audit r2 N4: the server answered (a «Немає зв'язку» on the hub is out of date then). */
  readonly onReachable?: () => void;
  /** Scenario audit r2 group 3 M-2: the card shows (true) or not, so the hub drops advice it would contradict. */
  readonly onShown?: (shown: boolean) => void;
  readonly fetchFn?: typeof fetch;
  /** Tests shorten it. */
  readonly retryMs?: number;
  /**
   * Scenario audit r5 g3 H-1 (З386): a tap on the card that did not lead into the room (the match ended meanwhile).
   * The card asks the server again by itself; the hub asks for the away result.
   */
  readonly onReturnFailed?: () => void;
  /** З386: how often the card asks again while it shows, so a match that ended takes it away. Tests shorten it. */
  readonly pollMs?: number;
  /**
   * Backlog D09 (spec §25 З454): the hub came up because the match's server stopped answering (its slot went down).
   * The match may come back on it a little later, so while the server says «no match» the card asks again every
   * `retryMs`, for `FOLLOW_UP_MS` after the hub opened.
   */
  readonly followUp?: boolean;
  /**
   * Backlog C09 (spec §25 З456): the match the server said was still held elsewhere is gone (an update stopped it, or
   * it ended): the hub asks for the away news again.
   */
  readonly onGone?: () => void;
}

/** Network audit r2 N4: how often the hub asks again while the server gives no answer. */
export const RETRY_MS = 10_000;

/** З386: how often a shown card asks whether the match still holds the seat. */
export const POLL_MS = 30_000;

/** Backlog D09 (З454): how long a hub opened by a lost match keeps asking for it (a slot back within ~2 min). */
export const FOLLOW_UP_MS = 180_000;

/**
 * Backlog D09, C09 (З457, З456): how long «still held elsewhere» answers are asked again: past the server's 5 minutes
 * for a match of another rules version (FOREIGN_VERSION_GRACE_MS), so the hub also hears when an update stopped it.
 */
export const PENDING_MS = 8 * 60_000;

export function ReturnBanner({
  onReturn,
  busy,
  onReachable,
  onShown,
  fetchFn = fetch,
  retryMs = RETRY_MS,
  onReturnFailed,
  pollMs = POLL_MS,
  followUp = false,
  onGone,
}: ReturnBannerProps) {
  const { t } = useI18n();
  const [target, setTarget] = useState<MyReturn | null>(null);
  const reachable = useRef(onReachable);
  reachable.current = onReachable;
  const retry = useRef<number | null>(null);
  /** An answer that comes after unmount schedules nothing and sets nothing. */
  const mounted = useRef(true);
  /** D09: until when a «no match» answer is asked again (0 = not at all). */
  const followUntil = useRef(followUp ? Date.now() + FOLLOW_UP_MS : 0);
  /** D09 (З457): until when a «still held elsewhere» answer is asked again (0 = none came yet). */
  const pendingUntil = useRef(0);
  const gone = useRef(onGone);
  gone.current = onGone;

  const load = useCallback(async (): Promise<void> => {
    const schedule = (): void => {
      if (retry.current !== null) window.clearTimeout(retry.current);
      retry.current = window.setTimeout(() => void load(), retryMs);
    };
    if (document.visibilityState !== 'visible') return;
    // A device with no session has no seat anywhere.
    const token = await TOKENS.get().catch(() => undefined);
    if (!mounted.current) return;
    if (token === undefined) {
      schedule();
      return;
    }
    if (token === null) {
      setTarget(null);
      return;
    }
    const { answer: r, pending } = await askMyReturnPending(ENDPOINT, token, fetchFn);
    if (!mounted.current) return;
    if (r === UNREACHABLE) {
      schedule();
      return;
    }
    if (retry.current !== null) window.clearTimeout(retry.current);
    retry.current = null;
    setTarget(r);
    reachable.current?.();
    // Backlog D09 (З457): the server says a live match on another machine still holds the seat (a hub opened from
    // scratch while its slot is down): ask again too, for PENDING_MS from the first such answer.
    if (r === null && pending && pendingUntil.current === 0)
      pendingUntil.current = Date.now() + PENDING_MS;
    if (r === null && !pending && pendingUntil.current !== 0) {
      pendingUntil.current = 0;
      gone.current?.();
    }
    const until = Math.max(followUntil.current, pending ? pendingUntil.current : 0);
    if (r === null && Date.now() < until) schedule();
    else if (r !== null) {
      followUntil.current = 0;
      pendingUntil.current = 0;
    }
  }, [fetchFn, retryMs]);

  // Network audit r2 L4: a notice that came while the hub was up (a failed create) is checked again a bit later, so it
  // goes once the server answers; at once would drop it before the server had a chance to recover.
  const wantsReachable = onReachable !== undefined;
  useEffect(() => {
    if (!wantsReachable) return;
    const id = window.setTimeout(() => void load(), retryMs);
    return () => window.clearTimeout(id);
  }, [wantsReachable, load, retryMs]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const onShow = (): void => void load();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('online', onShow);
      mounted.current = false;
      if (retry.current !== null) window.clearTimeout(retry.current);
      retry.current = null;
    };
  }, [load]);

  // D09: a hub already on screen (a reload, a tap on the card) learns later that the match's server stopped answering.
  useEffect(() => {
    if (!followUp) return;
    followUntil.current = Date.now() + FOLLOW_UP_MS;
    void load();
  }, [followUp, load]);

  const shown = target !== null;

  // З386: while the card shows, the match may end without this player (friends finished, the results closed).
  useEffect(() => {
    if (!shown) return;
    const id = window.setInterval(() => void load(), pollMs);
    return () => window.clearInterval(id);
  }, [shown, load, pollMs]);

  // З386: a tap that ends with the hub still here (busy back to false) did not get into the room: ask again at once,
  // so a match that ended takes the card away instead of leaving a button that does nothing.
  const tapped = useRef(false);
  const failed = useRef(onReturnFailed);
  failed.current = onReturnFailed;
  useEffect(() => {
    if (busy || !tapped.current) return;
    tapped.current = false;
    void load();
    failed.current?.();
  }, [busy, load]);
  useEffect(() => {
    onShown?.(shown);
    return () => onShown?.(false);
  }, [onShown, shown]);

  if (target === null) return null;
  // Network audit r2 N10: a waiting room left by a closed tab is offered as the room, not as a match in play.
  const waiting = target.waiting;
  return (
    <section className="rl-card inbox" data-testid="return-match" aria-live="polite">
      <p>{t(waiting ? 'ui.hub.returnWaitingText' : 'ui.hub.returnText')}</p>
      <div className="card-actions">
        <Button
          variant="primary"
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            tapped.current = true;
            onReturn(target.matchId);
          }}
        >
          {t(waiting ? 'ui.hub.returnWaitingGo' : 'ui.hub.returnGo')}
        </Button>
      </div>
    </section>
  );
}
