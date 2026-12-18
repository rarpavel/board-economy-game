/**
 * issue 101 view state of the match screen: when each reaction arrived on this device, which bubbles are up (2.5 s,
 * decision 5), the mute list of this match (decision 3) and the line the live region announces.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactionId } from '@rollisle/protocol';
import { deviceStorage } from '../app/storage.ts';
import type { RoomSession } from '../net/session.ts';
import { BUBBLE_MS, liveBubbles, loadMuted, saveMuted } from './reactions.ts';

type Got = { readonly reaction: RoomSession['reactions'][number]; readonly receivedAt: number };

export interface ReactionView {
  readonly bubbles: ReadonlyMap<number, ReactionId>;
  readonly muted: ReadonlySet<number>;
  readonly toggleMute: (seat: number) => void;
  /** The newest reaction from a seat that is not muted, for the polite live region. */
  readonly latest: { readonly seat: number; readonly id: ReactionId; readonly n: number } | null;
}

export function useReactions(session: RoomSession): ReactionView {
  const [got, setGot] = useState<readonly Got[]>([]);
  const seen = useRef(new WeakSet<object>());
  const [now, setNow] = useState(() => performance.now());
  const [muted, setMuted] = useState<ReadonlySet<number>>(() =>
    loadMuted(deviceStorage(), session.matchId),
  );
  const count = useRef(0);
  const [latest, setLatest] = useState<ReactionView['latest']>(null);

  useEffect(() => {
    const fresh = session.reactions.filter((r) => !seen.current.has(r));
    if (fresh.length === 0) return;
    const at = performance.now();
    for (const r of fresh) seen.current.add(r);
    setGot((g) => [
      ...g.filter((x) => at - x.receivedAt < BUBBLE_MS),
      ...fresh.map((reaction) => ({ reaction, receivedAt: at })),
    ]);
    setNow(at);
    const last = [...fresh].reverse().find((r) => !muted.has(r.seat));
    if (last !== undefined) {
      count.current += 1;
      setLatest({ seat: last.seat, id: last.id, n: count.current });
    }
  }, [session.reactions, muted]);

  // Wake once when the oldest bubble is due to go; nothing runs while no bubble is up.
  useEffect(() => {
    const due = got.map((x) => x.receivedAt + BUBBLE_MS).filter((t) => t > now);
    if (due.length === 0) return;
    const id = window.setTimeout(() => setNow(performance.now()), Math.min(...due) - now);
    return () => window.clearTimeout(id);
  }, [got, now]);

  const toggleMute = useCallback(
    (seat: number) =>
      setMuted((m) => {
        const next = new Set(m);
        if (!next.delete(seat)) next.add(seat);
        saveMuted(deviceStorage(), session.matchId, next);
        return next;
      }),
    [session.matchId],
  );

  return { bubbles: liveBubbles(got, muted, now), muted, toggleMute, latest };
}
