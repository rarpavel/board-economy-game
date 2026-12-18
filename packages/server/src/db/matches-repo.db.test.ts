/**
 * #62 against a real Postgres (`pnpm --filter @rollisle/server test:db`, DATABASE_URL required; CI job `db`).
 * Each test uses fresh match ids, so the suite needs no cleanup between tests.
 */
import { randomUUID } from 'node:crypto';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from '../deal.ts';
import { hashToken } from '../lobby.ts';
import { Match, replay } from '../match.ts';
import { seededRng } from '../rng.test-util.ts';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import {
  appendActions,
  claimMatch,
  createMatch,
  finishMatch,
  listRecoverable,
  loadForRecovery,
  renewLeases,
  startMatch,
  type NewMatch,
} from './matches-repo.ts';
import { migrateDb } from './migrate.ts';

let h: DbHandle;
const T0 = new Date('2026-12-17T12:00:00Z');
const MIN = 60_000;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

function newRow(over: Partial<NewMatch> = {}): NewMatch {
  return {
    id: randomUUID(),
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 60 },
    ownerMachine: 'm-a',
    leaseUntil: new Date(T0.getTime() + MIN),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
    ...over,
  };
}

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Plays a whole 4-seat match in memory with random legal intents (as match.test.ts). */
function playOut(seed: number): Match {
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

describe('matches repo (#62)', () => {
  it('round trip: written action by action, replay(journal) equals memory and the snapshot', async () => {
    const m = playOut(3);
    const row = newRow();
    const token = 'seat-token-secret';
    const userId = 'user-abc-123';
    await createMatch(h.db, row);
    await startMatch(
      h.db,
      row.id,
      [
        { seat: 0, userId, tokenHash: hashToken(token), botLevel: null },
        { seat: 1, userId: null, tokenHash: hashToken('other'), botLevel: null },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      T0,
    );
    const states: unknown[] = [];
    // State after each entry, to write the snapshot of each one as the room will.
    for (let i = 0; i < m.journal.length; i++) {
      const e = m.journal[i];
      if (e === undefined) throw new Error('gap');
      const state = replay(m.journal.slice(0, i + 1));
      states.push(state);
      const r = await appendActions(h.db, row.id, 'm-a', e.seq - 1, [e], {
        seq: e.seq,
        state,
        room: { v: 1 },
      });
      expect(r).toEqual({ ok: true });
    }
    const rec = await loadForRecovery(h.db, row.id);
    expect(rec).not.toBeNull();
    if (rec === null) return;
    expect(rec.match.status).toBe('playing');
    expect(rec.match.lastSeq).toBe(m.state.seq);
    expect(rec.journal).toEqual(m.journal);
    expect(replay(rec.journal)).toEqual(m.state);
    expect(rec.snapshot?.seq).toBe(m.state.seq);
    expect(rec.snapshot?.state).toEqual(m.state);
    expect(rec.seats.map((s) => s.botLevel)).toEqual([null, null, 'easy', 'easy']);

    // D90: no seat token hash or account id in the journal or the snapshot.
    const dump = await h.db.execute(
      sql`select (select coalesce(string_agg(action::text, ''), '') from journal where match_id = ${row.id})
          || (select state::text || room::text from snapshots where match_id = ${row.id}) as all`,
    );
    const text = String((dump.rows[0] as { all: string }).all);
    expect(text.length).toBeGreaterThan(1000);
    expect(text).not.toContain(hashToken(token));
    expect(text).not.toContain(userId);
  });

  it('batched append writes several entries and one snapshot', async () => {
    const m = playOut(5);
    const row = newRow();
    await createMatch(h.db, row);
    await startMatch(h.db, row.id, [], T0);
    const batch = m.journal.slice(0, 5);
    const r = await appendActions(h.db, row.id, 'm-a', 0, batch, {
      seq: 5,
      state: replay(batch),
      room: { v: 1 },
    });
    expect(r.ok).toBe(true);
    const rec = await loadForRecovery(h.db, row.id);
    expect(rec?.journal.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(rec?.snapshot?.seq).toBe(5);
  });

  it('optimistic lock: a stale seq or another owner is a conflict and writes nothing', async () => {
    const m = playOut(7);
    const row = newRow();
    await createMatch(h.db, row);
    await startMatch(h.db, row.id, [], T0);
    const [e1, e2] = m.journal;
    if (e1 === undefined || e2 === undefined) throw new Error('short journal');
    const snap = (seq: number) => ({ seq, state: replay(m.journal.slice(0, seq)), room: {} });
    expect(await appendActions(h.db, row.id, 'm-a', 0, [e1], snap(1))).toEqual({ ok: true });
    // Same seq again (a second writer that thinks last_seq is 0).
    expect(await appendActions(h.db, row.id, 'm-a', 0, [e1], snap(1))).toEqual({
      ok: false,
      reason: 'conflict',
    });
    // Another machine.
    expect(await appendActions(h.db, row.id, 'm-b', 1, [e2], snap(2))).toEqual({
      ok: false,
      reason: 'conflict',
    });
    const rec = await loadForRecovery(h.db, row.id);
    expect(rec?.journal.map((e) => e.seq)).toEqual([1]);
    expect(rec?.snapshot?.seq).toBe(1);
  });

  it('claim: another machine takes the match only after the lease ran out, then writes', async () => {
    const m = playOut(11);
    const row = newRow({ ownerMachine: 'm-a', leaseUntil: new Date(T0.getTime() + MIN) });
    await createMatch(h.db, row);
    // A waiting room cannot be claimed or written.
    expect(await claimMatch(h.db, row.id, 'm-b', T0, T0)).toBeNull();
    await startMatch(h.db, row.id, [], T0);
    const [e1, e2] = m.journal;
    if (e1 === undefined || e2 === undefined) throw new Error('short journal');
    const snap = (seq: number) => ({ seq, state: replay(m.journal.slice(0, seq)), room: {} });
    expect((await appendActions(h.db, row.id, 'm-a', 0, [e1], snap(1))).ok).toBe(true);
    const later = new Date(T0.getTime() + 2 * MIN);
    // Lease still valid: refused.
    expect(await claimMatch(h.db, row.id, 'm-b', T0, later)).toBeNull();
    // Lease expired: m-b gets it at last_seq 1; m-a can no longer write.
    expect(await claimMatch(h.db, row.id, 'm-b', later, new Date(later.getTime() + MIN))).toBe(1);
    expect((await appendActions(h.db, row.id, 'm-a', 1, [e2], snap(2))).ok).toBe(false);
    expect((await appendActions(h.db, row.id, 'm-b', 1, [e2], snap(2))).ok).toBe(true);
    // Finished: no more writes, no second finish.
    expect(await finishMatch(h.db, row.id, 'm-b', 'finished', later)).toBe(true);
    expect(await finishMatch(h.db, row.id, 'm-b', 'abandoned', later)).toBe(false);
    expect(await claimMatch(h.db, row.id, 'm-b', later, later)).toBeNull();
  });

  it('the journal rejects UPDATE (append-only trigger)', async () => {
    const m = playOut(9);
    const row = newRow();
    await createMatch(h.db, row);
    await startMatch(h.db, row.id, [], T0);
    const [e1] = m.journal;
    if (e1 === undefined) throw new Error('short journal');
    await appendActions(h.db, row.id, 'm-a', 0, [e1], {
      seq: 1,
      state: replay([e1]),
      room: {},
    });
    await expect(
      h.db.execute(sql`update journal set actor = 1 where match_id = ${row.id}`),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringMatching(/append-only/) }),
    });
    // DELETE stays possible for the retention job (#122).
    await h.db.execute(sql`delete from journal where match_id = ${row.id}`);
  });

  it('rejects non-integer numbers before writing (D1)', async () => {
    await expect(createMatch(h.db, newRow({ settings: { speed: 1.5 } }))).rejects.toThrow(
      /non-integer/,
    );
  });

  it('waiting codes are unique only among waiting rooms', async () => {
    const code = randomUUID().slice(0, 6).toUpperCase();
    const a = newRow({ code });
    await createMatch(h.db, a);
    await expect(createMatch(h.db, newRow({ code }))).rejects.toThrow();
    await startMatch(h.db, a.id, [], T0);
    await createMatch(h.db, newRow({ code }));
  });

  it('leases: renew, list recoverable by owner or expired lease, finish', async () => {
    const machine = `m-${randomUUID()}`;
    const mine = newRow({ ownerMachine: machine });
    const expired = newRow({ ownerMachine: `gone-${randomUUID()}`, leaseUntil: T0 });
    const alive = newRow({
      ownerMachine: `other-${randomUUID()}`,
      leaseUntil: new Date(T0.getTime() + 10 * MIN),
    });
    for (const r of [mine, expired, alive]) {
      await createMatch(h.db, r);
      await startMatch(
        h.db,
        r.id,
        [{ seat: 0, userId: null, tokenHash: null, botLevel: null }],
        T0,
      );
    }
    const now = new Date(T0.getTime() + MIN / 2);
    const ids = (await listRecoverable(h.db, machine, now)).map((r) => r.id);
    expect(ids).toContain(mine.id);
    expect(ids).toContain(expired.id);
    expect(ids).not.toContain(alive.id);

    expect(await renewLeases(h.db, machine, new Date(T0.getTime() + 5 * MIN))).toBe(1);
    expect(
      await finishMatch(h.db, mine.id, machine, 'finished', now, [
        { seat: 0, total: 30, substituted: 2 },
      ]),
    ).toBe(true);
    const rec = await loadForRecovery(h.db, mine.id);
    expect(rec?.match.status).toBe('finished');
    expect((await listRecoverable(h.db, machine, now)).map((r) => r.id)).not.toContain(mine.id);
    // Not the owner: nothing changes.
    expect(await finishMatch(h.db, alive.id, machine, 'abandoned', now)).toBe(false);
  });
});
