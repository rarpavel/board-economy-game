/**
 * A seat's cash in the HUD (redesign G1, game-feel audit C2 steps 1–3): the number counts to its new value (power3.out
 * on the motion clock), a signed delta floats up next to it and the number pulses in success or danger. Money that
 * arrives waits for the board's coins to land on it (`MoneyFeed`, island plan I-M1). «Менше руху» and «Без анімацій»
 * show the new value at once; the delta then stands still (motion.css drops keyframes) until CASH_DELTA_MS. The
 * element keeps `data-testid="cash"` and only the number; the delta is a sibling hidden from screen readers (the cash
 * itself is read).
 */
import { gsap } from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { KEEP, sleepMotion } from '../motion/clock.ts';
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
  /** Landings of the board's coins; without it money shows as the state brings it. */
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
  const counter = useRef({ value: cash });
  const tween = useRef<gsap.core.Tween | null>(null);
  const keys = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deltaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const wakeRef = useRef(wake);
  wakeRef.current = wake;

  // Shows a change of the target: the count, the floating delta and the pulse.
  const show = useRef((change: number): void => {
    const t = target.current;
    if (t === null || change === 0) return;
    const value = t.target;
    keys.current += 1;
    const key = keys.current;
    setDelta({ key, amount: change });
    if (deltaTimer.current !== null) clearTimeout(deltaTimer.current);
    deltaTimer.current = setTimeout(() => {
      deltaTimer.current = null;
      setDelta((d) => (d?.key === key ? null : d));
    }, CASH_DELTA_MS);
    tween.current?.progress(1).kill();
    const ms = cashCountMs(change, modeRef.current);
    if (ms === 0 || wakeRef.current?.() !== true) {
      counter.current.value = value;
      setShown(value);
      return;
    }
    tween.current = gsap.to(counter.current, {
      value,
      duration: ms / 1000,
      ease: 'power3.out',
      data: KEEP,
      onUpdate: () => setShown(Math.round(counter.current.value)),
      onComplete: () => setShown(value),
    });
    sleepMotion();
  });

  const armSettle = useRef((): void => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
    if (target.current?.waiting !== true) return;
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      show.current(target.current?.settle() ?? 0);
    }, CASH_WAIT_MS);
  });

  useEffect(() => {
    const t = target.current;
    if (t === null) return;
    // Without coins (no board feed, or no motion) arriving money has nothing to wait for.
    show.current(
      feed === undefined || mode === 'none' ? t.setCash(cash) + t.settle() : t.setCash(cash),
    );
    armSettle.current();
  }, [cash, feed, mode]);

  useEffect(() => {
    if (feed === undefined) return;
    return feed.subscribe(seat, (amount) => {
      show.current(target.current?.landed(amount) ?? 0);
      armSettle.current();
    });
  }, [feed, seat]);

  useEffect(
    () => () => {
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
      if (deltaTimer.current !== null) clearTimeout(deltaTimer.current);
      tween.current?.kill();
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
        key={delta?.key ?? 0}
      >
        {formatAmount(locale, shown)}
      </span>
      {delta !== null && (
        <span
          key={delta.key}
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
