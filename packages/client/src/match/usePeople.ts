/**
 * Issue 110 decisions 5 and 9: «Додати в друзі», «Заблокувати», «Поскаржитися на нік» for the other humans of a
 * match, from the avatar menu and the results. Knows who is already a friend (one GET /api/friends, only once the room
 * has named another person) and what this device did during the match, so a friend or a blocked player gets no
 * «Додати в друзі»; until that list arrives nobody gets it. Blocks made elsewhere are not listed by the server: it
 * refuses those requests (notShared / notFound), and then the button goes away without a line, so nobody learns of a
 * block (decision 5).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { FriendsApi, type RequestRefusal } from '../net/friends.ts';
import type { RoomSession } from '../net/session.ts';

export interface Person {
  readonly seat: number;
  readonly userId: string;
  readonly nick: string | null;
  readonly tag: number | null;
}

export interface PeopleView {
  /** The other humans of this match the room named, by seat. */
  readonly bySeat: ReadonlyMap<number, Person>;
  readonly canAdd: (userId: string) => boolean;
  readonly blocked: (userId: string) => boolean;
  /** A friend (the friends list is mutual) played this match: issue 120 decision 3. */
  readonly withFriend: boolean;
  /** The answer to the last action on this person, for a status line next to the buttons. */
  readonly note: (userId: string) => MessageKey | null;
  readonly busy: boolean;
  readonly add: (userId: string) => Promise<void>;
  /** Null when another action was still running. */
  readonly block: (userId: string) => Promise<boolean | null>;
  /** D314: the nick by default; «Інша скарга» names another reason. Null when another action was still running. */
  readonly report: (
    userId: string,
    kind?: 'nick' | 'request' | 'behavior' | 'other',
  ) => Promise<boolean | null>;
  /** M6: «Розблокувати» a player blocked here; null when another action was still running. */
  readonly unblock: (userId: string) => Promise<boolean | null>;
}

const REFUSAL_TEXT: Partial<Record<RequestRefusal, MessageKey>> = {
  alreadyFriends: 'ui.friends.err.alreadyFriends',
  requestOpen: 'ui.friends.err.requestOpen',
  limit: 'ui.friends.err.limit',
  rate: 'ui.friends.err.rate',
};

export function usePeople(session: RoomSession, fetchFn: typeof fetch = fetch): PeopleView {
  const you = session.welcome?.seat ?? null;
  const matchId = session.matchId;
  const bySeat = useMemo(
    () => new Map(session.players.filter((p) => p.seat !== you).map((p) => [p.seat, p] as const)),
    [session.players, you],
  );
  const [api, setApi] = useState<FriendsApi | null>(null);
  /** Friends by user id; null until GET /api/friends answered. */
  const [friends, setFriends] = useState<ReadonlySet<string> | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [blockedIds, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<ReadonlyMap<string, MessageKey>>(new Map());
  const [busy, setBusy] = useState(false);
  /** Taps faster than a render must not send twice. */
  const inFlight = useRef(false);
  const named = bySeat.size > 0;

  useEffect(() => {
    if (!named) return;
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null || !live) return;
      const a = new FriendsApi(ENDPOINT, token, fetchFn);
      const view = await a.load();
      if (!live) return;
      setApi(a);
      if (view !== null) setFriends(new Set(view.friends.map((f) => f.userId)));
    });
    return () => {
      live = false;
    };
  }, [named, fetchFn]);

  const noteFor = (userId: string, key: MessageKey): void =>
    setNotes((m) => new Map(m).set(userId, key));

  /** Null when another action is still running (then nothing changes on screen). */
  const run = async <T>(job: (a: FriendsApi) => Promise<T>): Promise<T | null> => {
    if (api === null || inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    try {
      return await job(api);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const add = async (userId: string): Promise<void> => {
    const result = await run((a) => a.requestAfterGame(userId, matchId));
    if (result === null) return;
    if ('ok' in result) {
      setDone((s) => new Set(s).add(userId));
      if (result.ok === 'accepted') setFriends((s) => new Set(s ?? []).add(userId));
      noteFor(userId, result.ok === 'sent' ? 'ui.friends.sent' : 'ui.friends.added');
      return;
    }
    if (result.refused === 'alreadyFriends') setFriends((s) => new Set(s ?? []).add(userId));
    if (result.refused === 'failed' || result.refused === 'rate' || result.refused === 'limit') {
      noteFor(userId, REFUSAL_TEXT[result.refused] ?? 'ui.hub.noConnection');
      return;
    }
    setDone((s) => new Set(s).add(userId));
    const key = REFUSAL_TEXT[result.refused];
    if (key !== undefined) noteFor(userId, key);
  };

  const block = async (userId: string): Promise<boolean | null> => {
    const ok = await run((a) => a.block(userId));
    if (ok === null) return null;
    if (ok) setBlocked((s) => new Set(s).add(userId));
    noteFor(userId, ok ? 'ui.friends.blocked' : 'ui.hub.noConnection');
    return ok;
  };

  const unblock = async (userId: string): Promise<boolean | null> => {
    const ok = await run((a) => a.unblock(userId));
    if (ok === null) return null;
    if (ok)
      setBlocked((s) => {
        const next = new Set(s);
        next.delete(userId);
        return next;
      });
    noteFor(userId, ok ? 'ui.friends.unblocked' : 'ui.hub.noConnection');
    return ok;
  };

  const report = async (
    userId: string,
    kind: 'nick' | 'request' | 'behavior' | 'other' = 'nick',
  ): Promise<boolean | null> => {
    const ok = await run((a) => a.report(userId, kind, matchId));
    if (ok === null) return null;
    noteFor(userId, ok ? 'ui.friends.reported' : 'ui.hub.noConnection');
    return ok;
  };

  return {
    bySeat: api === null ? new Map() : bySeat,
    canAdd: (userId) =>
      friends !== null && !friends.has(userId) && !blockedIds.has(userId) && !done.has(userId),
    blocked: (userId) => blockedIds.has(userId),
    withFriend:
      friends !== null &&
      [...bySeat.values()].some((p) => friends.has(p.userId) && !blockedIds.has(p.userId)),
    note: (userId) => notes.get(userId) ?? null,
    busy,
    add,
    block,
    report,
    unblock,
  };
}
