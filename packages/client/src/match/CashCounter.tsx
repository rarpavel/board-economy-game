/**
 * A seat's cash in the HUD (redesign G1, game-feel audit C2 steps 1–3): the number counts to its new value (power3.out
 * on the motion clock), a signed delta floats up next to it and the number pulses in success or danger. The counter
 * keeps the board's moment (`MoneyFeed`, island plan I-M1): a payer's cash drops as its coins leave, a payee's grows
 * as they land, the rest (a purchase, a building) shows when the board ends playing. «Менше руху» and «Без анімацій»
 * show the new value at once; the delta then stands still (motion.css drops keyframes) until CASH_DELTA_MS. The
 * element keeps `data-testid="cash"` and only the number; the delta is a sibling hidden from screen readers (the cash
 * itself is read).
 */
import { useEffect, useRef, useState } from 'react';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { countTo } from '../motion/countUp.ts';
import { Coin } from '../ui/hud/index.ts';
import {
  CASH_COUNT_BIG_FROM,
  CASH_COUNT_BIG_MS,
  CASH_COUNT_MS,
  CASH_DELTA_MS,
  CASH_WAIT_MS,
  TIMING,
  type MotionMode,
} from '../motion/timing.ts';
import { CashTarget } from './cashTarget.ts';
import type { MoneyFeed } from './moneyFeed.ts';

/** How long the count to a change of `delta` takes in `mode`; 0 = show at once. */
export function cashCountMs(delta: number, mode: MotionMode): number {
  if (mode === 'none' || mode === 'reduced' || delta === 0) return 0;
  const base = Math.abs(delta) > CASH_COUNT_BIG_FROM ? CASH_COUNT_BIG_MS : CASH_COUNT_MS;
  return Math.round(base * TIMING[mode].k);
}

interface Delta {
  readonly key: number;
  readonly amount: number;
}

export function CashCounter({
  seat,
  cash,
  feed,
  mode,
  wake,
}: {
  seat: number;
  cash: number;
  /** The board's money as it plays; without it money shows as the state brings it. */
  feed?: MoneyFeed | undefined;
  mode: MotionMode;
  /** Starts the frame source of the motion clock; false when there is none (then the value shows at once). */
  wake?: (() => boolean) | undefined;
}) {
  const { locale } = useI18n();
  const [shown, setShown] = useState(cash);
  const [delta, setDelta] = useState<Delta | null>(null);
  const target = useRef<CashTarget | null>(null);
  target.current ??= new CashTarget(cash);
  const shownRef = useRef(cash);
  const stopCount = useRef<(() => void) | null>(null);
  const keys = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deltaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const wakeRef = useRef(wake);
  wakeRef.current = wake;

  const clearSettle = (): void => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  };

  // Shows a change of the target: the count, the floating delta and the pulse; `quiet` = only the new value.
  const show = useRef((change: number, quiet = false): void => {
    const t = target.current;
    if (t === null || change === 0) return;
    const value = t.target;
    // A count still running ends at its own value; the new one starts from there.
    stopCount.current?.();
    stopCount.current = null;
    const put = (n: number): void => {
      shownRef.current = n;
      setShown(n);
    };
    if (quiet) {
      put(value);
      return;
    }
    keys.current += 1;
    const key = keys.current;
    setDelta({ key, amount: change });
    if (deltaTimer.current !== null) clearTimeout(deltaTimer.current);
    deltaTimer.current = setTimeout(() => {
      deltaTimer.current = null;
      setDelta((d) => (d?.key === key ? null : d));
    }, CASH_DELTA_MS);
    const ms = cashCountMs(change, modeRef.current);
    if (ms === 0 || wakeRef.current?.() !== true) {
      put(value);
      return;
    }
    stopCount.current = countTo(shownRef.current, value, ms, put);
  });

  useEffect(() => {
    const t = target.current;
    if (t === null) return;
    t.setCash(cash);
    clearSettle();
    // Without the board's money (no feed, «Без анімацій») the state shows as it comes.
    if (feed === undefined || mode === 'none') {
      show.current(t.settle());
      return;
    }
    // The board plays: its end settles the rest. Otherwise wait a moment for it to start (the state and its events
    // come together); a state the board never plays (a rejoin) catches up quietly, as it is no money moving.
    if (feed.playing || !t.waiting) return;
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      show.current(target.current?.settle() ?? 0, true);
    }, CASH_WAIT_MS);
  }, [cash, feed, mode]);

  useEffect(() => {
    if (feed === undefined || mode === 'none') return;
    const offMoved = feed.subscribe(seat, (d) => show.current(target.current?.moved(d) ?? 0));
    const offBusy = feed.onBusy((busy) => {
      clearSettle();
      if (!busy) show.current(target.current?.settle() ?? 0);
    });
    return () => {
      offMoved();
      offBusy();
    };
  }, [feed, seat, mode]);

  useEffect(
    () => () => {
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
      if (deltaTimer.current !== null) clearTimeout(deltaTimer.current);
      stopCount.current?.();
    },
    [],
  );

  const tone = delta === null ? '' : delta.amount > 0 ? 'plus' : 'minus';
  return (
    <span className="cash-wrap">
      <span
        className={`cash${tone === '' ? '' : ` pulse-${tone}`}`}
        data-testid="cash"
        data-cash={cash}
        // Re-audit r6 i1 L1: five digits take a step smaller in a phone's chip (layout-portrait/landscape.css).
        data-long={Math.abs(shown) >= 10_000 ? '' : undefined}
        key={`cash-${delta?.key ?? 0}`}
      >
        {/* Round-2 audit H7 (u1 H6): cash reads as money, with the HUD's coin. */}
        <Coin />
        {formatAmount(locale, shown)}
      </span>
      {delta !== null && (
        <span
          key={`delta-${delta.key}`}
          className={`cash-delta ${tone}`}
          data-testid="cash-delta"
          aria-hidden="true"
        >
          {formatAmount(locale, delta.amount, true)}
        </span>
      )}
    </span>
  );
}
