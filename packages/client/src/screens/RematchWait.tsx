/**
 * «Реванш разом» for the friend (D19, issue 99): the link was accepted; the friend's match is still on. The screen asks
 * the server every 2 s until the rematch room is ready (then the app joins it) or there is none / no seat left.
 * «На головну» stops waiting.
 */
import { useEffect, useRef } from 'react';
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
      if (s?.status === 'ready') done.current.onReady(s.roomId);
      else if (s?.status === 'gone') done.current.onGone();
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
      <Button variant="text" onClick={onHub}>
        {t('ui.room.toHub')}
      </Button>
    </main>
  );
}
