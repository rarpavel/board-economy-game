/**
 * Finished sample matches written through the real repository (#62 path), for the backup round trip (#75): the dry
 * run of `scripts/backup-roundtrip.sh` and `verify-restore.db.test.ts` seed a database with them. Deterministic
 * test randomness only: never used by a room.
 */
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { dealStart, matchSetup } from '../deal.ts';
import { Match } from '../match.ts';
import { seededRng } from '../rng.test-util.ts';

const MACHINE = 'm-backup-sample';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Plays a whole 4-seat match in memory with legal intents (as matches-repo.db.test.ts). */
export function playOut(seed: number): Match {
  const rng = seededRng(seed);
  const m = Match.start(
    dealStart(matchSetup(4), ['human-0', 'human-1', 'bot-0', 'bot-1'], rng),
    rng,
  );
  const pick = seededRng(seed + 1000);
  let id = 0;
  for (let step = 0; step < 20_000; step++) {
    m.advance();
    const s = m.state;
    if (s.status === 'finished') return m;
    if (step === 400 && !s.lastRound && !s.roundStart && s.status === 'playing') {
      m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' });
      continue;
    }
    const p = pendingDecisions(s)[0];
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    const legal = legalOptions(s, p.seat, p.decision);
    const intent = pick.int(3) === 0 ? legal[pick.int(legal.length)] : legal[0];
    if (intent === undefined) throw new Error('no legal option');
    m.submit(p.seat, uuid(++id), intent);
  }
  throw new Error('match did not finish');
}

/** Writes `count` finished matches (journal + final snapshot) and returns their ids. */
export async function seedSampleMatches(db: Db, count: number, seed = 75): Promise<string[]> {
  const ids: string[] = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const m = playOut(seed + i);
    const id = randomUUID();
    await createMatch(db, {
      id,
      code: null,
      seats: 4,
      settings: { seats: 4, limitMin: 60 },
      ownerMachine: MACHINE,
      leaseUntil: new Date(now.getTime() + 60_000),
      engineVersion: ENGINE_VERSION,
      serverBuild: 'backup-sample',
      protocolVersion: PROTOCOL_VERSION,
    });
    await startMatch(
      db,
      id,
      [0, 1, 2, 3].map((seat) => ({
        seat,
        userId: null,
        tokenHash: null,
        botLevel: seat >= 2 ? 'easy' : null,
      })),
      now,
    );
    const r = await appendActions(db, id, MACHINE, 0, m.journal, {
      seq: m.state.seq,
      state: m.state,
      room: { v: 1 },
    });
    if (!r.ok) throw new Error(`sample match ${id}: journal write conflict`);
    if (!(await finishMatch(db, id, MACHINE, 'finished', now))) {
      throw new Error(`sample match ${id}: not finished`);
    }
    ids.push(id);
  }
  return ids;
}
