/**
 * Round-3 audit u4 M2: the player's own nick, for their own seat in the waiting room and the match. The room names a
 * 13–17 player by an alias to the others and by null to that player (D191, D431: `players`, `lobbyNicks`), who just chose the
 * nick in onboarding; the session of this browser profile knows it and shows it back to its owner alone.
 */
import { useEffect, useState } from 'react';
import { AccountApi } from '../net/account.ts';
import { ENDPOINT, TOKENS } from './endpoint.ts';

/** The own nick while `inRoom` (read once per room visit); null before the answer, offline or without a session. */
export function useOwnNick(inRoom: boolean): string | null {
  const [nick, setNick] = useState<string | null>(null);
  useEffect(() => {
    if (!inRoom) return;
    let live = true;
    new AccountApi(ENDPOINT, TOKENS)
      .session()
      .then((s) => {
        if (live) setNick(s?.nick ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [inRoom]);
  return nick;
}
