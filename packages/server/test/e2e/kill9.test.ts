/**
 * #65, stage B gate (spec §16в step 3, D81): a real server process with a real Postgres is killed with SIGKILL in
 * the middle of an auction, a debt and an open trade; after the restart the match continues from the journal and
 * the clients rejoin. `pnpm --filter @rollisle/server test:kill9` (DATABASE_URL required).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client, type Room } from '@colyseus/sdk';
import { legalOptions, pendingDecisions, type ClientIntent } from '@rollisle/bots';
import { project, reduce, type Action, type MatchState, type SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../../src/db/client.ts';
import { loadForRecovery } from '../../src/db/matches-repo.ts';
import { migrateDb } from '../../src/db/migrate.ts';
import { replay } from '../../src/match.ts';
import { findScenario, writeFixture, type Fixture, type Scenario } from './fixtures.ts';

const MACHINE = 'test-machine';
const TIME_SCALE = '0.2';
const MAIN = fileURLToPath(new URL('../../src/main.ts', import.meta.url));

let h: DbHandle;
let server: ChildProcess | null = null;
const players: Player[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterEach(async () => {
  for (const p of players.splice(0)) await p.room.leave().catch(() => undefined);
  server?.kill('SIGKILL');
  server = null;
});
afterAll(async () => {
  await h.close();
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() =>
        typeof a === 'object' && a !== null ? resolve(a.port) : reject(new Error('no port')),
      );
    });
  });
}

/** Spawns `node src/main.ts` and waits for its readiness line. */
async function startServer(): Promise<string> {
  const port = await freePort();
  const child = spawn(process.execPath, [MAIN], {
    env: {
      ...process.env,
      PORT: String(port),
      FLY_MACHINE_ID: MACHINE,
      ROOM_TIME_SCALE: TIME_SCALE,
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server = child;
  let log = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${log}`)), 30_000);
    const onData = (d: Buffer): void => {
      log += d.toString();
      if (log.includes('rollisle server listening on')) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
    child.once('exit', (code) => reject(new Error(`server exited ${code}:\n${log}`)));
  });
  return `http://127.0.0.1:${port}`;
}

async function kill(): Promise<void> {
  const child = server;
  server = null;
  if (child === null) return;
  const gone = new Promise((r) => child.once('exit', r));
  child.kill('SIGKILL');
  await gone;
}

interface Player {
  readonly seat: SeatId;
  readonly room: Room;
  readonly inbox: ServerMessage[];
}

async function join(endpoint: string, fx: Fixture, seat: SeatId): Promise<Player> {
  const room = await new Client(endpoint).joinById(fx.matchId, {
    protocolVersion: PROTOCOL_VERSION,
    matchId: fx.matchId,
    seatToken: fx.tokens[seat],
  });
  room.reconnection.enabled = false;
  const inbox: ServerMessage[] = [];
  for (const t of ['welcome', 'state', 'timers', 'events', 'notice', 'accepted', 'rejected']) {
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  }
  const p = { seat, room, inbox };
  players.push(p);
  return p;
}

async function until<T>(
  get: () => T | undefined | Promise<T | undefined>,
  what: string,
  ms = 20_000,
): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function lastState(p: Player) {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === 'state') return m.state;
  }
  return undefined;
}

let ids = 0;
const nextId = (): string => `6f1c2a7e-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}`;

/** Sends an intent and waits for its answer. */
async function act(
  p: Player,
  intent: ClientIntent,
): Promise<Extract<ServerMessage, { type: 'accepted' | 'rejected' }>> {
  const clientActionId = nextId();
  p.room.send('action', { clientActionId, seatId: p.seat, action: intent });
  return until(
    () =>
      p.inbox.find(
        (m): m is Extract<ServerMessage, { type: 'accepted' | 'rejected' }> =>
          (m.type === 'accepted' || m.type === 'rejected') && m.clientActionId === clientActionId,
      ),
    `answer to ${intent.type}`,
  );
}

/** The engine accepts `intent` from `seat` now (no randomness in these intents). */
function legalNow(s: MatchState, seat: SeatId, intent: ClientIntent): boolean {
  return reduce(s, { ...intent, seq: s.seq + 1, by: seat } as unknown as Action).ok;
}

async function dbState(fx: Fixture): Promise<{
  state: MatchState;
  lastSeq: number;
  journalLen: number;
  actionIdAt: (seq: number) => string | undefined;
}> {
  const rec = await loadForRecovery(h.db, fx.matchId);
  if (rec === null) throw new Error('match gone');
  return {
    state: replay(rec.journal),
    lastSeq: rec.match.lastSeq,
    journalLen: rec.journal.length,
    actionIdAt: (seq) => rec.journal[seq - 1]?.clientActionId,
  };
}

/** The live action of a scenario (spec #65 decision 3). */
function liveAction(kind: Scenario, s: MatchState): { seat: SeatId; intent: ClientIntent } {
  if (kind === 'auction') {
    for (const p of pendingDecisions(s)) {
      if (p.decision.kind !== 'auction') continue;
      const bid = legalOptions(s, p.seat, p.decision).find((i) => i.type === 'BID');
      if (bid !== undefined) return { seat: p.seat, intent: bid };
    }
    throw new Error('no bid');
  }
  if (kind === 'debt') {
    const p = pendingDecisions(s).find((x) => x.decision.kind === 'debt');
    if (p === undefined) throw new Error('no debt');
    const m = legalOptions(s, p.seat, p.decision).find((i) => i.type === 'MORTGAGE');
    if (m === undefined) throw new Error('nothing to mortgage');
    return { seat: p.seat, intent: m };
  }
  const offer = Object.values(s.trades).find((o) => o.from === 0 && o.to === 1);
  if (offer === undefined) throw new Error('no offer');
  for (const extra of [0, 10, 20, 50]) {
    const intent = {
      type: 'TRADE_COUNTER',
      offerId: offer.id,
      expectedVersion: offer.version,
      give: offer.get,
      get: { ...offer.give, cash: offer.give.cash + extra },
    } as ClientIntent;
    if (legalNow(s, 1, intent)) return { seat: 1, intent };
  }
  throw new Error('no legal counter');
}

/** The match goes on after the restart (spec #65 acceptance 3). */
async function continueMatch(kind: Scenario, fx: Fixture, ps: Player[]): Promise<void> {
  const seatOf = (seat: SeatId): Player => {
    const p = ps.find((x) => x.seat === seat);
    if (p === undefined) throw new Error(`no player for seat ${seat}`);
    return p;
  };
  const s = (await dbState(fx)).state;
  if (kind === 'auction') {
    const top = s.interrupts[s.interrupts.length - 1];
    if (top?.kind === 'auction') {
      const next = pendingDecisions(s)
        .filter((p) => p.decision.kind === 'auction' && p.seat !== top.high?.seat)
        .map((p) => ({ p, bid: legalOptions(s, p.seat, p.decision).find((i) => i.type === 'BID') }))
        .find((x) => x.bid !== undefined);
      // Spec #65: another bid is accepted after the restart (the fixture leaves a second open bidder).
      if (next?.bid === undefined) throw new Error('no second bidder after the restart');
      expect((await act(seatOf(next.p.seat), next.bid)).type).toBe('accepted');
    }
    // The auction closes by its timer.
    await until(async () => {
      const st = (await dbState(fx)).state;
      return st.interrupts.some((i) => i.kind === 'auction') ? undefined : true;
    }, 'auction closed');
    return;
  }
  if (kind === 'debt') {
    const top = s.interrupts[s.interrupts.length - 1];
    if (top?.kind === 'debt' && legalNow(s, top.debtor, { type: 'DEBT_PAY' })) {
      expect((await act(seatOf(top.debtor), { type: 'DEBT_PAY' })).type).toBe('accepted');
    }
    // Paid, or the debt timer applies the default (auto-liquidation).
    await until(async () => {
      const st = (await dbState(fx)).state;
      return st.interrupts.some((i) => i.kind === 'debt') ? undefined : true;
    }, 'debt settled');
    return;
  }
  const counter = Object.values(s.trades).find((o) => o.from === 1 && o.to === 0);
  const original = Object.values(s.trades).find((o) => o.from === 0 && o.to === 1);
  const pick = counter ?? original;
  if (pick === undefined) throw new Error('the offer did not survive the restart');
  const accept = {
    type: 'TRADE_ACCEPT',
    offerId: pick.id,
    expectedVersion: pick.version,
  } as ClientIntent;
  expect((await act(seatOf(pick.to), accept)).type).toBe('accepted');
  await until(async () => {
    const st = (await dbState(fx)).state;
    return Object.keys(st.trades).length === 0 ? true : undefined;
  }, 'trade completed');
}

/**
 * Journal integrity: seq without gaps or repeats; cash >= 0 at every step; money invariant 1 (engine-draft §6): the
 * sum of cash changes only by what the bank paid out or took in, as the MONEY events of that step show.
 */
async function checkJournal(fx: Fixture): Promise<void> {
  const rec = await loadForRecovery(h.db, fx.matchId);
  if (rec === null) throw new Error('match gone');
  expect(rec.journal.map((e) => e.seq)).toEqual(rec.journal.map((_, i) => i + 1));
  let state = null as unknown as MatchState;
  const sum = (s: MatchState): number => s.seats.reduce((n, p) => n + p.cash, 0);
  for (const e of rec.journal) {
    const result = reduce(state, e.action);
    if (!result.ok) throw new Error(`seq ${e.seq} rejected on replay`);
    if (state !== null) {
      let bank = 0;
      for (const ev of result.events) {
        if (ev.type !== 'MONEY') continue;
        if (ev.payload.from === null && ev.payload.to !== null) bank += ev.payload.amount;
        if (ev.payload.from !== null && ev.payload.to === null) bank -= ev.payload.amount;
      }
      expect(sum(result.state) - sum(state), `money at seq ${e.seq}`).toBe(bank);
    }
    for (const p of result.state.seats) expect(p.cash).toBeGreaterThanOrEqual(0);
    state = result.state;
  }
}

describe.each(['auction', 'debt', 'trade'] as const)('kill -9 during %s (#65)', (kind) => {
  it.each(['immediately', 'after persist'] as const)(
    'killed %s: recovers and continues',
    async (point) => {
      // Live matches other tests left behind would be restored by this machine too.
      await h.db.execute(
        `update matches set status = 'abandoned' where status in ('playing', 'paused')`,
      );
      const fx = await writeFixture(h.db, MACHINE, findScenario(kind));
      let endpoint = await startServer();
      const seats = [0, 1, 2] as SeatId[];
      let ps = await Promise.all(seats.map((s) => join(endpoint, fx, s)));
      const live = liveAction(kind, fx.state);
      const answer = await act(ps[live.seat] as Player, live.intent);
      expect(answer.type).toBe('accepted');
      const n = answer.type === 'accepted' ? answer.seq : -1;
      const liveId = answer.clientActionId;
      if (point === 'after persist') {
        await until(async () => ((await dbState(fx)).lastSeq >= n ? true : undefined), 'persisted');
      }
      await kill();
      players.splice(0);

      endpoint = await startServer();
      ps = await Promise.all(seats.map((s) => join(endpoint, fx, s)));
      const db = await dbState(fx);
      // The DB holds a journal prefix: the live action at seq N, or (immediate kill only) lost with nothing after
      // it. A room timer may have journaled a system action after N before the kill.
      if (point === 'after persist' || db.lastSeq >= n) {
        expect(db.lastSeq).toBeGreaterThanOrEqual(n);
        expect(db.actionIdAt(n)).toBe(liveId);
      } else {
        expect(db.lastSeq).toBe(n - 1);
      }
      expect(db.journalLen).toBe(db.lastSeq);
      for (const p of ps) {
        const st = await until(() => lastState(p), `state of seat ${p.seat}`);
        expect(st.seq).toBe(db.lastSeq);
        expect(st).toEqual(project(db.state, { kind: 'seat', seat: p.seat }));
      }
      await continueMatch(kind, fx, ps);
      await checkJournal(fx);
    },
  );
});

describe('trade TTL after a restart (#65)', () => {
  it('an open offer keeps counting from the snapshot, not from its full TTL', async () => {
    await h.db.execute(
      `update matches set status = 'abandoned' where status in ('playing', 'paused')`,
    );
    const m = findScenario('trade');
    const offer = Object.values(m.state.trades).find((o) => o.from === 0 && o.to === 1);
    if (offer === undefined) throw new Error('no offer');
    const leftMs = 2_000;
    expect(offer.ttlMs).toBeGreaterThanOrEqual(10 * leftMs);
    const fx = await writeFixture(h.db, MACHINE, m, { tradeLeftMs: leftMs });
    const t0 = Date.now();
    await startServer();
    const expired = await until(
      async () => {
        const rec = await loadForRecovery(h.db, fx.matchId);
        return rec?.journal.find(
          (e) => e.action.type === 'SYS_TRADE_EXPIRE' && e.action.offerId === offer.id,
        );
      },
      'offer expired',
      offer.ttlMs * Number(TIME_SCALE) + 10_000,
    );
    expect(expired.seq).toBe(fx.state.seq + 1);
    // Room time runs 1/TIME_SCALE faster: 2 s of TTL take 0.4 s; the full TTL would take ttl·scale.
    expect(Date.now() - t0).toBeLessThan((offer.ttlMs * Number(TIME_SCALE)) / 2);
  });
});
