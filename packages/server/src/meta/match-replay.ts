/**
 * Spec §25 З790: a past match, turn by turn, for a player who sat in it. `GET /api/profile/matches/{matchId}/replay`
 * → `{ replay }` or `{ unavailable }`. Rebuilt from the journal the server keeps for 30 days anyway (D93): nothing new
 * is stored and nothing is kept longer. Every state and event goes through the same projection and schema check as in
 * the live room (outbound.ts), so the player gets what their seat saw then, never the deck, the auction passes or
 * the others' offers; for the part when someone else held the seat, only what a spectator saw.
 *
 * The rebuilt match must be the one that was played: the same engine version, no rejected action, and the final state
 * equal to the stored one. Otherwise the answer says so instead of showing a match that never was.
 */
import { isDeepStrictEqual } from 'node:util';
import { setImmediate as nextTick } from 'node:timers/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ENGINE_VERSION, reduce } from '@rollisle/engine';
import type { MatchState, RulesetConfig, SeatId, Viewer } from '@rollisle/engine';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { isDeleting } from '../accounts/deleting.ts';
import type { GameAuth } from '../auth/auth.ts';
import { isBotActionId } from '../bot-action-id.ts';
import type { Db } from '../db/client.ts';
import { toJournalEntry } from '../db/journal-entry.ts';
import { journal, matchResults, matchSeats, matches, snapshots } from '../db/schema.ts';
import type { JournalEntry } from '../match.ts';
import { metrics } from '../metrics.ts';
import { eventMessages, stateMessage, type EventsMessage, type Outgoing } from '../outbound.ts';
import { send } from '../profile.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import { JOURNAL_KEEP_MS } from '../retention/rules.ts';

export const MATCH_REPLAY_PATH = /^\/api\/profile\/matches\/([^/]+)\/replay$/;
/** Replays per player and hour: each one reads a whole journal and runs the engine over it. */
export const REPLAY_LIMIT = { windowMs: 60 * 60_000, max: 30 } as const;
/** The engine works on the game server's own thread: it gives way to the rooms after this many actions. */
export const ACTIONS_PER_TICK = 10;

/** `gone`: past the 30 days, or no journal; `rules`: this server's rules do not rebuild the match exactly. */
export type Unavailable = 'gone' | 'rules';

type WireState = Extract<Outgoing, { type: 'state' }>['state'];

/** One turn (or the start before the first one, a mini-deck round start with the turn after it, the end). */
export interface ReplayFrame {
  readonly batches: readonly Pick<EventsMessage, 'seq' | 'events'>[];
  /** After the frame's last action. */
  readonly state: WireState;
}

export interface MatchReplay {
  readonly seat: SeatId;
  readonly config: RulesetConfig;
  readonly frames: readonly ReplayFrame[];
  /** Spec §25 З970: seqs of the player's own moves; the room's timeouts and the substitute are not. */
  readonly own: readonly number[];
}

/**
 * The moves of `seat` that the person made: the room's own (a timeout) have no client action id, and its bot in the
 * person's place marks them (bot-action-id.ts). `substituted`: turns that bot played, as the match counted them. With
 * some and no mark the journal is older than the mark and cannot tell whose moves they are: then none is the person's.
 */
export function ownMoves(
  entries: readonly JournalEntry[],
  seat: SeatId,
  viewer: (seq: number) => Viewer,
  substituted: number,
): number[] {
  const sent = entries.filter(
    (e) => e.actor === seat && e.clientActionId !== undefined && viewer(e.seq).kind === 'seat',
  );
  const own = sent.filter((e) => !isBotActionId(e.clientActionId ?? ''));
  return substituted > 0 && own.length === sent.length ? [] : own.map((e) => e.seq);
}

/**
 * Who the player was at each journal seq: their seat, but a spectator while someone else held it: up to `joinedSeq`
 * (a bot, before «Покликати друга») and after `leftSeq` (the substitute, after «Вийти»).
 */
export function viewerAt(
  seat: SeatId,
  joinedSeq: number | null,
  leftSeq: number | null,
): (seq: number) => Viewer {
  return (seq) =>
    (joinedSeq !== null && seq <= joinedSeq) || (leftSeq !== null && seq > leftSeq)
      ? { kind: 'spectator' }
      : { kind: 'seat', seat };
}

/** The match by turns; null when the journal does not rebuild `stored`. Throws only on a broken journal row. */
export async function replayFrames(
  entries: readonly JournalEntry[],
  stored: { readonly seq: number; readonly state: unknown },
  viewer: (seq: number) => Viewer,
): Promise<Pick<MatchReplay, 'config' | 'frames'> | null> {
  const frames: ReplayFrame[] = [];
  let batches: Pick<EventsMessage, 'seq' | 'events'>[] = [];
  let state = null as unknown as MatchState;
  /** The open frame has its turn (or is the start before the first one): the next turn opens another. */
  let full = true;
  const close = (): void => {
    const sent = stateMessage(state, viewer(state.seq));
    if (sent.type === 'state') frames.push({ batches, state: sent.state });
    batches = [];
  };
  for (const [i, e] of entries.entries()) {
    if (i > 0 && i % ACTIONS_PER_TICK === 0) await nextTick();
    const before = state;
    const r = reduce(before, e.action);
    if (!r.ok) return null;
    const starts = r.events.some((x) => x.type === 'TURN_STARTED');
    // Every 6th round opens without a turn (the mini-deck is drawn first), and the match's end has none.
    const pauses = before !== null && before.turn !== null && r.state.turn === null;
    if (before !== null && (pauses || (starts && full))) close();
    if (pauses) full = false;
    else if (starts) full = true;
    state = r.state;
    for (const m of eventMessages({ seq: e.seq, events: r.events }, state, viewer(e.seq)))
      batches.push({ seq: m.seq, events: m.events });
  }
  if (state === null || state.status !== 'finished' || state.seq !== stored.seq) return null;
  // The stored state came through JSON (no undefined fields): the rebuilt one is compared the same way.
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(state)), stored.state)) return null;
  close();
  return { config: state.config, frames };
}

/** Whether a finished match can be asked for, from what is cheap to know; the exact check is the replay itself. */
export function replayable(
  m: {
    readonly status: string;
    readonly finishedAt: Date | null;
    readonly engineVersion: string;
    readonly stored: boolean;
  },
  now: Date,
): 'ready' | Unavailable {
  // The rows of a blocked or uncounted match can outlive the term: it is the term that counts, not the rows.
  if (
    m.status !== 'finished' ||
    m.finishedAt === null ||
    now.getTime() - m.finishedAt.getTime() >= JOURNAL_KEEP_MS ||
    !m.stored
  )
    return 'gone';
  return m.engineVersion === ENGINE_VERSION ? 'ready' : 'rules';
}

/** Null for a match the player did not sit in, and until the meta job counted it (as past-match.ts). */
export async function matchReplayOf(
  db: Db,
  userId: string,
  matchId: string,
  now: Date,
): Promise<MatchReplay | Unavailable | null> {
  const [mine] = await db
    .select({
      seat: matchResults.seat,
      status: matches.status,
      finishedAt: matches.finishedAt,
      engineVersion: matches.engineVersion,
      lastSeq: matches.lastSeq,
      joinedSeq: matchSeats.joinedSeq,
      leftSeq: matchSeats.leftSeq,
      substituted: matchSeats.turnsSubstituted,
      storedSeq: snapshots.seq,
      stored: snapshots.state,
    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .innerJoin(
      matchSeats,
      and(eq(matchSeats.matchId, matchResults.matchId), eq(matchSeats.seat, matchResults.seat)),
    )
    .leftJoin(snapshots, eq(snapshots.matchId, matchResults.matchId))
    .where(and(eq(matchResults.matchId, matchId), eq(matchResults.userId, userId)));
  if (mine === undefined) return null;
  const can = replayable({ ...mine, stored: mine.storedSeq !== null }, now);
  if (can !== 'ready' || mine.storedSeq === null) return can === 'ready' ? 'gone' : can;
  const rows = await db
    .select({
      seq: journal.seq,
      actor: journal.actor,
      clientActionId: journal.clientActionId,
      action: journal.action,
    })
    .from(journal)
    .where(eq(journal.matchId, matchId))
    .orderBy(asc(journal.seq));
  if (rows.length !== mine.lastSeq || rows.some((r, i) => r.seq !== i + 1)) return 'gone';
  const seat = mine.seat as SeatId;
  try {
    const entries = rows.map(toJournalEntry);
    const viewer = viewerAt(seat, mine.joinedSeq, mine.leftSeq);
    const played = await replayFrames(entries, { seq: mine.storedSeq, state: mine.stored }, viewer);
    if (played !== null)
      return { seat, ...played, own: ownMoves(entries, seat, viewer, mine.substituted) };
    console.error(`match ${matchId}: the replay differs from the match`);
  } catch (e) {
    console.error(`match ${matchId}: the replay failed`, (e as Error).message);
  }
  return 'rules';
}

export async function handleMatchReplay(
  auth: GameAuth,
  db: Db,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    if (limits !== null) {
      const { windowMs, max } = REPLAY_LIMIT;
      const r = await limits.hit(`replay:${session.user.id}`, windowMs, max, Date.now());
      if (!r.allowed) {
        metrics.rateLimited.inc('replay');
        return send(res, 429, { retryAfterMs: r.retryAfterMs });
      }
    }
    const id = z.uuid().safeParse(MATCH_REPLAY_PATH.exec((req.url ?? '').split('?')[0] ?? '')?.[1]);
    const replay = id.success
      ? await matchReplayOf(db, session.user.id, id.data, new Date())
      : null;
    if (replay === null) return send(res, 404);
    return send(res, 200, typeof replay === 'string' ? { unavailable: replay } : { replay });
  } catch (e) {
    console.error('match replay request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
