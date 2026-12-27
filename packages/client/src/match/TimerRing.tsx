/**
 * Ring around the decision with the server deadline (ux-spec-v2 §6.4 «Кільце»). The number is shown too, so the
 * timer never rests on the ring alone (design system: critical timer = color + digits).
 */
import { useContext, useEffect, useState } from 'react';
import { ClockStopped } from './clockStopped.ts';
import { audio } from '../audio/engine.ts';
import { msRemaining, ringFraction, ringLabel, timerCue, type TimerSound } from './countdown.ts';

const R = 18;
const C = 2 * Math.PI * R;

export function TimerRing({
  msLeft,
  receivedAt,
  sound,
  label,
}: {
  msLeft: number;
  receivedAt: number;
  sound?: TimerSound;
  /** What the ring counts (re-audit r5 u2 L7); shown by the trade draft, elsewhere for screen readers only. */
  label?: string;
}) {
  const stopped = useContext(ClockStopped);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (stopped) return;
    // Back from a stop: count from now, or the stop's length would show up for a tick.
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [stopped]);
  const left = msRemaining(msLeft, receivedAt, now);
  const sec = Math.ceil(left / 1000);
  const frac = ringFraction(left, msLeft);
  useEffect(() => {
    // Runs once per shown second, so the sound is at most once a second.
    const id = sound === undefined ? null : timerCue(sound, sec);
    if (id !== null) audio().play(id);
  }, [sound, sec]);
  return (
    // Scenario audit r2 group 7 M-3: the ring sits in live regions (the action bar, the role pick), where its digits were
    // read out every second over the text. A timer is not live (ARIA `timer`, live off): the digits stay readable.
    <span
      className={`timer${sec <= 5 ? ' critical' : ''}`}
      data-testid="timer"
      role="timer"
      aria-live="off"
    >
      <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
        <circle cx="22" cy="22" r={R} className="track" />
        <circle
          cx="22"
          cy="22"
          r={R}
          className="fill"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <span className={sec >= 60 ? 'sec long' : 'sec'}>{ringLabel(sec)}</span>
      {label !== undefined && <span className="timer-label">{label}</span>}
    </span>
  );
}
