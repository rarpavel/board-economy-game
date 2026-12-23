/**
 * «Реванш разом» for the friend (D19, issue 99): the link was accepted; the friend's match is still on. The screen asks
 * the server every 2 s until the rematch room is ready (then the app joins it) or there is none / no seat left.
 * «На головну» stops waiting.
 */
import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/engine.ts';
import { clockText } from '../match/results.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { rematchStatus } from '../net/invite.ts';
import { Button } from '../ui/index.ts';

/** How often the server is asked (its guidance: about 2 s). */
export const REMATCH_POLL_MS = 2000;

export interface RematchWaitProps {
  readonly invite: string;
  readonly onReady: (roomId: string) => void;
  readonly onGone: () => void;
  readonly onHub: () => void;
  readonly fetchFn?: typeof fetch;
}

export function RematchWait({ invite, onReady, onGone, onHub, fetchFn = fetch }: RematchWaitProps) {
  const { t } = useI18n();
  // The answers go to the newest callbacks; a new render must not accept the link again.
  const done = useRef({ onReady, onGone });
  done.current = { onReady, onGone };
  // Scenario audit r1 group 4 M8: how far the friend's match has come, and a sound and buzz when the rematch is ready
  // (the role pick there gives ~15 s, so a friend who put the phone down hears it).
  const [clock, setClock] = useState<{ readonly clockMs: number; readonly limitMs: number } | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const ask = async (accept: boolean): Promise<void> => {
      const token = await TOKENS.get();
      if (!live) return;
      if (token === null) {
        done.current.onGone();
        return;
      }
      const s = await rematchStatus(ENDPOINT, token, invite, accept, fetchFn);
      if (!live) return;
      if (s?.status === 'waiting' && s.clockMs !== undefined && s.limitMs !== undefined)
        setClock({ clockMs: s.clockMs, limitMs: s.limitMs });
      if (s?.status === 'ready') {
        // Sound audit L4 (D319): «everyone is in» sounds like a friend joining, not like an incoming offer.
        audio().play('sfx.island.join');
        done.current.onReady(s.roomId);
      } else if (s?.status === 'gone') done.current.onGone();
      // Waiting, or the network failed: ask again; an accept that did not get through is sent again.
      else timer = window.setTimeout(() => void ask(accept && s === null), REMATCH_POLL_MS);
    };
    void ask(true);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [invite, fetchFn]);
  return (
    <main className="screen rematch-wait" data-testid="rematch-wait">
      <p role="status">{t('ui.rematchTogether.waiting')}</p>
      {clock !== null && (
        <p data-testid="rematch-wait-clock">
          {t('ui.rematchTogether.clock', {
            clock: clockText(clock.clockMs),
            limit: clockText(clock.limitMs),
          })}
        </p>
      )}
      <Button variant="text" onClick={onHub}>
        {t('ui.room.toHub')}
      </Button>
    </main>
  );
}
