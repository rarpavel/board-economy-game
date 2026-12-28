/**
 * Reads the pairs of issue #830 from the database (spec §25 З690): finished matches whose journal still exists
 * (30 days, #122). It only selects; the verdicts go to the caller and are stored nowhere.
 */
import { and, asc, eq, gte } from 'drizzle-orm';
import { ENGINE_VERSION, type SeatId } from '@rollisle/engine';
import type { Db } from '../db/client.ts';
import { toJournalEntry } from '../db/journal-entry.ts';
import { journal, matches, matchSeats } from '../db/schema.ts';
import {
  judgePair,
  pieceTalks,
  type PairMatch,
  type PairVerdict,
  type PieceTalk,
} from './collusion.ts';

export interface JudgedPair {
  readonly users: readonly [string, string];
  /** The judged matches, newest last. */
  readonly matchIds: readonly string[];
  readonly verdict: PairVerdict;
}

export interface CollusionReport {
  readonly pairs: readonly JudgedPair[];
  /** Matches left out: the journal is gone, does not replay, or was played on another engine version. */
  readonly unreadable: readonly { readonly matchId: string; readonly why: string }[];
}

interface Person {
  readonly seat: SeatId;
  readonly userId: string;
  readonly joinedSeq: number | null;
  readonly leftSeq: number | null;
}

/**
 * Judges every two people who finished at least `minShared` matches together since `since`, each with a third person
 * at the table: without one there is nobody they could play against, and nobody to compare the partner with.
 */
export async function judgePairs(db: Db, since: Date, minShared: number): Promise<CollusionReport> {
  const rows = await db
    .select({
      matchId: matchSeats.matchId,
      seat: matchSeats.seat,
      userId: matchSeats.userId,
      joinedSeq: matchSeats.joinedSeq,
      leftSeq: matchSeats.leftSeq,
      engineVersion: matches.engineVersion,
    })
    .from(matchSeats)
    .innerJoin(matches, eq(matches.id, matchSeats.matchId))
    .where(and(eq(matches.status, 'finished'), gte(matches.finishedAt, since)))
    .orderBy(asc(matches.finishedAt), asc(matches.id), asc(matchSeats.seat));
  const tables = new Map<string, Person[]>();
  const versions = new Map<string, string>();
  for (const { matchId, seat, userId, joinedSeq, leftSeq, engineVersion } of rows) {
    versions.set(matchId, engineVersion);
    if (userId === null) continue;
    const people = tables.get(matchId) ?? [];
    people.push({ seat: seat as SeatId, userId, joinedSeq, leftSeq });
    tables.set(matchId, people);
  }

  const shared = new Map<string, { users: [string, string]; matchIds: string[] }>();
  for (const [matchId, people] of tables) {
    if (people.length < 3) continue;
    const users = people.map((p) => p.userId).sort();
    users.forEach((a, i) => {
      for (const b of users.slice(i + 1)) {
        const pair = shared.get(`${a} ${b}`) ?? { users: [a, b], matchIds: [] };
        pair.matchIds.push(matchId);
        shared.set(`${a} ${b}`, pair);
      }
    });
  }
  const regular = [...shared.values()].filter((p) => p.matchIds.length >= minShared);

  const talks = new Map<string, PieceTalk[]>();
  const unreadable: { matchId: string; why: string }[] = [];
  const readable = (id: string): boolean => talks.has(id);
  // One journal in memory at a time: a match has thousands of rows.
  for (const matchId of new Set(regular.flatMap((p) => p.matchIds))) {
    // Other rules can replay without an error and still give other money and owners.
    const version = versions.get(matchId);
    if (version !== ENGINE_VERSION) {
      unreadable.push({ matchId, why: `engine ${String(version)}` });
      continue;
    }
    const entries = await db
      .select({
        seq: journal.seq,
        actor: journal.actor,
        clientActionId: journal.clientActionId,
        action: journal.action,
      })
      .from(journal)
      .where(eq(journal.matchId, matchId))
      .orderBy(asc(journal.seq));
    const people = tables.get(matchId) ?? [];
    try {
      if (entries.length === 0) throw new Error('no journal');
      talks.set(
        matchId,
        pieceTalks(entries.map(toJournalEntry), (seat, seq) => {
          const p = people.find((x) => x.seat === seat);
          return (
            p === undefined ||
            ((p.joinedSeq === null || seq > p.joinedSeq) &&
              (p.leftSeq === null || seq <= p.leftSeq))
          );
        }),
      );
    } catch (e) {
      unreadable.push({ matchId, why: e instanceof Error ? e.message : String(e) });
    }
  }

  const pairs = regular.flatMap(({ users, matchIds: all }): JudgedPair[] => {
    const matchIds = all.filter(readable);
    if (matchIds.length < minShared) return [];
    const history = matchIds.flatMap((id): PairMatch[] => {
      const people = tables.get(id) ?? [];
      const t = talks.get(id);
      const a = people.find((p) => p.userId === users[0]);
      const b = people.find((p) => p.userId === users[1]);
      if (t === undefined || a === undefined || b === undefined) return [];
      const others = people.filter((p) => p !== a && p !== b).map((p) => p.seat);
      return [{ players: [a.seat, b.seat], others, talks: t }];
    });
    return [{ users, matchIds, verdict: judgePair(history) }];
  });
  pairs.sort((x, y) => y.verdict.scoreCenti - x.verdict.scoreCenti);
  return { pairs, unreadable };
}
