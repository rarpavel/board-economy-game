/**
 * Match clock (texts-v1 §4.6 «Годинник {clock} з {limit}:00»); in the last round the banner takes its place
 * (ux-spec-v2 §6.10, #56). The clock runs from the room's last `timers` message. After the emergency limit a banner
 * stays over the clock (D220), and a chip counts the doubles in a row of the running turn.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { tabStorage } from '../app/storage.ts';
import type { State } from '../board/model.ts';
import type { MessageKey, MessageValues } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { Icon } from '../ui/icon/Icon.tsx';
import { ClockStopped } from './clockStopped.ts';
import { clockText } from './results.ts';

/** The banner over the clock and its values; null while only the clock shows (texts-v1 §4.9). */
export function clockBanner(
  state: State,
  turnBudgetMs: number | null,
  extraRound: boolean,
): { readonly key: MessageKey; readonly values?: MessageValues } | null {
  // ux-spec-v2 §6.10: a last round extended by one more full round (D162) says so in that round.
  if (state.lastRound)
    return { key: extraRound ? 'ui.banner.lastRoundMore' : 'ui.banner.lastRound' };
  // D220: after the emergency limit the banner stays for everyone until the match ends.
  if (state.emergency && turnBudgetMs !== null)
    return { key: 'ui.banner.emergency', values: { sec: Math.round(turnBudgetMs / 1000) } };
  return null;
}

/** Doubles in a row of the seat whose turn it is, 0 when none (texts-v1 §4.9 `ui.chip.doubles`). */
export function doublesInRow(state: State): number {
  const seat = state.turn?.seat;
  return state.seats.find((s) => s.seat === seat)?.doublesInTurn ?? 0;
}

/**
 * Round 5 u4 L4: the room counts at most 12 s of a turn's decision time (К8, D45; DECISION_CAP_SEC in
 * packages/bots/src/sim/match.ts), so the clock between two `timers` messages runs on for at most that long.
 */
export const CLOCK_RUN_ON_MS = 12_000;

/**
 * The clock on screen: the room's last value plus the time since it came, at most CLOCK_RUN_ON_MS ahead; a new value
 * below what is shown holds the shown one (within the same bound) instead of stepping back. Never past the limit.
 */
export function shownClock(
  clockMs: number,
  sinceMs: number,
  limitMs: number,
  prevShown: number | null,
): number {
  const fresh = clockMs + Math.min(CLOCK_RUN_ON_MS, Math.max(0, sinceMs));
  const held =
    prevShown === null ? fresh : Math.max(fresh, Math.min(prevShown, clockMs + CLOCK_RUN_ON_MS));
  return Math.min(limitMs, held);
}

/**
 * The value last shown, per match (a rematch is another match and starts from its own 0). Scenario audit r2 group 4
 * L-3: kept per match id, not per session object or per mount: a rejoin (the session briefly without `timers`) and
 * the bar mounted again in another layout dropped it, and the clock stepped back (1:04 → 0:55).
 */
let lastShown: { readonly matchId: string; readonly ms: number } | null = null;

/**
 * Backlog D07 (spec §25 З453): a reload dropped the value kept in memory, and the clock stepped back from what the
 * tab had shown (0:31 → 0:23) to the room's last value. The tab keeps it over a reload too.
 */
const CLOCK_SHOWN_KEY = 'rollisle.clockShown';

function shownBefore(matchId: string): number | null {
  if (lastShown?.matchId === matchId) return lastShown.ms;
  try {
    const kept = JSON.parse(tabStorage().getItem(CLOCK_SHOWN_KEY) ?? 'null') as unknown;
    if (typeof kept !== 'object' || kept === null) return null;
    const { matchId: id, ms } = kept as { matchId?: unknown; ms?: unknown };
    return id === matchId && typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0
      ? ms
      : null;
  } catch {
    return null;
  }
}

function keepShown(matchId: string, ms: number): void {
  if (lastShown?.matchId === matchId && lastShown.ms === ms) return;
  lastShown = { matchId, ms };
  tabStorage().setItem(CLOCK_SHOWN_KEY, JSON.stringify({ matchId, ms: Math.floor(ms) }));
}

/** The match clock on screen, ms: one value for the pill and for the screen reader's «План» (backlog D04, З571). */
export function useMatchClock(timers: RoomSession['timers'], matchId: string): number | null {
  /**
   * When the current `timers` came. Stamped in the same render as the value (state adjusted during render), not in an
   * effect after it: that render read the new clock with the old stamp, ran up to 12 s ahead, and the hold kept it.
   */
  const [stamp, setStamp] = useState(() => ({ timers, at: performance.now() }));
  if (stamp.timers !== timers) setStamp({ timers, at: performance.now() });
  const receivedAt = stamp.timers === timers ? stamp.at : performance.now();
  // Network audit r4 L6: under «Сервер оновлюється, годинник стоїть» the match clock stands, like the rings.
  const stopped = useContext(ClockStopped);
  const [now, setNow] = useState(() => performance.now());
  /** When the stop began; on resume the stamp moves on by the stop, so the clock does not jump by its length. */
  const stoppedAt = useRef<number | null>(null);
  useEffect(() => {
    if (stopped) {
      stoppedAt.current = performance.now();
      return;
    }
    const at = performance.now();
    const since = stoppedAt.current;
    stoppedAt.current = null;
    if (since !== null) setStamp((s) => ({ ...s, at: s.at + (at - since) }));
    setNow(at);
    const id = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(id);
  }, [stopped]);
  if (timers === null) return null;
  const clock = shownClock(timers.clockMs, now - receivedAt, timers.limitMs, shownBefore(matchId));
  keepShown(matchId, clock);
  return clock;
}

export interface ClockBarProps {
  readonly session: RoomSession;
  readonly state: State;
  /** The round after the one in which the last round was called (D162). */
  readonly extraRound?: boolean;
  /**
   * UI redesign M3 (plan H15, mock HUD): the phone's pill «Раунд 7 ▬ 23:10», the bar the share of the limit played; the
   * full «Годинник 23:10 з 40:00» is said to the screen reader.
   */
  readonly withRound?: boolean;
  /**
   * Round 2 (u3 M4): in the phone frame the doubles show as a badge on the clock's corner, so the HUD keeps its rows
   * when they come and go; the full «Дублів поспіль: N» is said to the screen reader.
   */
  readonly doublesBadge?: boolean;
}

export function ClockBar({
  session,
  state,
  extraRound = false,
  withRound = false,
  doublesBadge = false,
}: ClockBarProps) {
  const { t } = useI18n();
  const timers = session.timers;
  const clock = useMatchClock(timers, session.matchId);

  if (state.status !== 'playing') return null;
  const banner = clockBanner(state, timers?.turnBudgetMs ?? null, extraRound);
  const doubles = doublesInRow(state);
  const chip =
    doubles > 0 &&
    (doublesBadge ? (
      <p className="rl-badge num doubles-badge" data-testid="doubles">
        <Icon name="dice" size={14} />
        <span aria-hidden="true">{doubles}</span>
        <span className="visually-hidden">{t('ui.chip.doubles', { n: doubles })}</span>
      </p>
    ) : (
      <p className="rl-chip num clock" data-testid="doubles">
        {t('ui.chip.doubles', { n: doubles })}
      </p>
    ));
  if (state.lastRound && banner !== null) {
    return (
      <>
        <p className="rl-banner" role="status" data-testid="last-round">
          {t(banner.key, banner.values)}
        </p>
        {chip}
      </>
    );
  }
  if (timers === null || clock === null) return chip === false ? null : chip;
  const clockLine = t('ui.match.clock', {
    clock: clockText(clock),
    limit: String(Math.round(timers.limitMs / 60000)),
  });
  return (
    <>
      {banner !== null && (
        <p className="rl-banner warn" role="status" data-testid="emergency">
          {t(banner.key, banner.values)}
        </p>
      )}
      {withRound ? (
        <p className="rl-chip num clock with-round" data-testid="clock">
          <span aria-hidden="true">{t('ui.plan.round', { round: state.round })}</span>
          <span className="clock-bar" aria-hidden="true">
            <span style={{ width: `${(clock / Math.max(1, timers.limitMs)) * 100}%` }} />
          </span>
          <span aria-hidden="true">{clockText(clock)}</span>
          <span className="visually-hidden">{t('ui.plan.round', { round: state.round })}</span>
          <span className="visually-hidden">{clockLine}</span>
        </p>
      ) : (
        <p className="rl-chip num clock" data-testid="clock">
          {clockLine}
        </p>
      )}
      {chip}
    </>
  );
}
