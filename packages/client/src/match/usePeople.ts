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
  /** How the room names this person in this match: a seat reference (D771), not a permanent id. */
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
  /**
   * Scenario audit r2 group 4 M-2: seats of this match whose person asked this one for friendship (checked every
   * `INCOMING_EVERY_MS`); «Додати в друзі» on their card accepts it.
   */
  readonly incomingSeats: readonly { readonly seat: number; readonly userId: string }[];
}

/** How often a match with other people asks whether one of them sent a friend request. */
export const INCOMING_EVERY_MS = 30_000;

const REFUSAL_TEXT: Partial<Record<RequestRefusal, MessageKey>> = {
  alreadyFriends: 'ui.friends.err.alreadyFriends',
  requestOpen: 'ui.friends.err.requestOpen',
  limit: 'ui.friends.err.limit',
  rate: 'ui.friends.err.rate',
};

/**
 * Safety audit r3 L3 (D433): a block from before a reload comes back from the server, so the match keeps hiding that
 * player's trade cards and reactions. Read once when the match opens (later the match's own blocks and unblocks are the
 * truth); a block made here meanwhile stays even if this answer predates it.
 */
function withBlocked(prev: ReadonlySet<string>, blocked: ReadonlySet<string>): ReadonlySet<string> {
  if ([...blocked].every((id) => prev.has(id))) return prev;
  return new Set([...prev, ...blocked]);
}

export function usePeople(session: RoomSession, fetchFn: typeof fetch = fetch): PeopleView {
  const you = session.welcome?.seat ?? null;
  const matchId = session.matchId;
  const bySeat = useMemo(
    () => new Map(session.players.filter((p) => p.seat !== you).map((p) => [p.seat, p] as const)),
    [session.players, you],
  );
  const [api, setApi] = useState<FriendsApi | null>(null);
  /** Friends as this match names them; null until GET /api/friends answered. */
  const [friends, setFriends] = useState<ReadonlySet<string> | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [blockedIds, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<ReadonlyMap<string, MessageKey>>(new Map());
  const [busy, setBusy] = useState(false);
  /** Senders of the open requests to this player, as this match names them. */
  const [incoming, setIncoming] = useState<ReadonlySet<string>>(new Set());
  /** Taps faster than a render must not send twice. */
  const inFlight = useRef(false);
  /** The names of the others: they change when someone takes a seat or another server takes the match over (D771). */
  const names = [...bySeat.values()].map((p) => p.userId).join(' ');

  useEffect(() => {
    if (names === '') return;
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null || !live) return;
      const a = new FriendsApi(ENDPOINT, token, fetchFn);
      const view = await a.knownInMatch(matchId);
      if (!live) return;
      setApi(a);
      if (view !== null) {
        setFriends(view.friends);
        setIncoming(view.incoming);
        setBlocked((prev) => withBlocked(prev, view.blocked));
      }
    });
    return () => {
      live = false;
      // Other names of the same people: nobody is «not a friend» until its own answer.
      setFriends(null);
    };
  }, [names, fetchFn, matchId]);

  // Scenario audit r2 group 4 M-2: a request sent during the match is seen in the match, not only on the hub after it.
  useEffect(() => {
    if (api === null) return;
    let live = true;
    const id = window.setInterval(() => {
      void api.knownInMatch(matchId).then((view) => {
        if (!live || view === null) return;
        setFriends(view.friends);
        setIncoming(view.incoming);
      });
    }, INCOMING_EVERY_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [api, matchId]);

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

  const canAdd = (userId: string): boolean =>
    friends !== null && !friends.has(userId) && !blockedIds.has(userId) && !done.has(userId);
  return {
    bySeat: api === null ? new Map() : bySeat,
    canAdd,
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
    incomingSeats:
      api === null
        ? []
        : [...bySeat.values()]
            .filter((p) => incoming.has(p.userId) && canAdd(p.userId))
            .map((p) => ({ seat: p.seat, userId: p.userId })),
  };
}
