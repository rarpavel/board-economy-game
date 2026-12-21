/**
 * Round-3 audit u4 M7: the limit «Грати» promises for a match against bots is the one the room will set. While the
 * player has no finished match the room turns «Навчальний темп» on by itself (D143, D132: 20 min, 25 on 5 players),
 * so the hub must not say 40 min then.
 */
import { useEffect, useState } from 'react';
import { defaultLimitMin, learningLimitMin } from '@rollisle/protocol';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { AccountApi } from '../net/account.ts';

/** The limit of a solo room of `seats` seats; `newcomer` null = unknown (the host default). */
export function soloLimitMin(seats: number, newcomer: boolean | null): number {
  return newcomer === true ? learningLimitMin(seats) : defaultLimitMin(seats);
}

/**
 * Whether the player has no finished match yet (D132): true for a profile without a guest yet, the session's count
 * otherwise; null while unknown or offline.
 */
export function useNewcomer(): boolean | null {
  const [newcomer, setNewcomer] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        if ((await TOKENS.get()) === null) {
          if (live) setNewcomer(true);
          return;
        }
        const s = await new AccountApi(ENDPOINT, TOKENS).session();
        const n = s?.finishedMatches ?? null;
        if (live) setNewcomer(n === null ? null : n === 0);
      } catch {
        // Unknown: the hub shows the host default.
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return newcomer;
}
