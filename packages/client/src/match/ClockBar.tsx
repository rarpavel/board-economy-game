/**
 * Match clock (texts-v1 §4.6 «Годинник {clock} з {limit}:00»); in the last round the banner takes its place
 * (ux-spec-v2 §6.10, #56). The clock runs from the room's last `timers` message.
 */
import { useEffect, useState } from 'react';
import type { State } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { clockText } from './results.ts';

export function ClockBar({ session, state }: { session: RoomSession; state: State }) {
  const { t } = useI18n();
  const timers = session.timers;
  const [receivedAt, setReceivedAt] = useState(() => performance.now());
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => setReceivedAt(performance.now()), [timers]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (state.status !== 'playing') return null;
  if (state.lastRound) {
    return (
      <p className="rl-banner" role="status" data-testid="last-round">
        {t('ui.banner.lastRound')}
      </p>
    );
  }
  if (timers === null) return null;
  const clock = Math.min(timers.limitMs, timers.clockMs + Math.max(0, now - receivedAt));
  return (
    <p className="rl-chip num clock" data-testid="clock">
      {t('ui.match.clock', {
        clock: clockText(clock),
        limit: String(Math.round(timers.limitMs / 60000)),
      })}
    </p>
  );
}
