/**
 * «Чому так сталося» (#95 decision 7, D68) for the first game: rent and moves of the match are collected from the
 * event feed, and the seat's numbers are taken when its own debt opens; the lines are built once the match ends.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { WireEvent } from '@rollisle/protocol';
import type { RoomSession } from '../net/session.ts';
import { activeDebt } from './manage.ts';
import { buildWhy, whySnapshot, type WhyLines, type WhySnapshot } from './why.ts';

type Seat = Parameters<typeof whySnapshot>[2];
type Feed = (listener: (seq: number, events: readonly WireEvent[]) => void) => () => void;

/** Only what the lines read: own moves and rent payments. */
function kept(e: WireEvent): boolean {
  return e.type === 'MOVED' || (e.type === 'MONEY' && e.payload?.['cause'] === 'rent');
}

export function useWhy(session: RoomSession, feed: Feed, firstGame: boolean): WhyLines | null {
  const events = useRef<WireEvent[]>([]);
  useEffect(() => {
    if (!firstGame) return;
    return feed((_seq, batch) => {
      for (const e of batch) if (kept(e)) events.current.push(e);
    });
  }, [feed, firstGame]);

  const state = session.state;
  const config = session.welcome?.config ?? null;
  const me = (session.welcome?.seat ?? null) as Seat | null;
  const snap = useRef<WhySnapshot | null>(null);
  const inDebt = useRef(false);
  const debt = state === null ? null : activeDebt(state);
  const own = debt !== null && debt.debtor === me;
  // The numbers of the moment the debt opened, before any mortgage or sale changes them.
  if (firstGame && own && !inDebt.current && state !== null && config !== null && me !== null) {
    snap.current = whySnapshot(state, config, me);
  }
  inDebt.current = own;

  const finished = state?.status === 'finished';
  return useMemo(
    () =>
      finished && firstGame && me !== null && snap.current !== null
        ? buildWhy(events.current, me, snap.current)
        : null,
    [finished, firstGame, me],
  );
}
