/**
 * #65 fixtures: a match played in memory with a scripted Rng and scripted intents until a target state (auction,
 * debt, open trade), then written to Postgres through the #62 repo as a live match of `machineId`, so a real
 * server process restores it at boot (#64). Each human seat gets a seat token; only its hash is stored.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { legalOptions, pendingDecisions, type ClientIntent, type Rng } from '@rollisle/bots';
import { ENGINE_VERSION, type MatchState, type SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import type { Db } from '../../src/db/client.ts';
import { appendActions, createMatch, startMatch } from '../../src/db/matches-repo.ts';
import { dealStart, matchSetup } from '../../src/deal.ts';
import { hashToken } from '../../src/lobby.ts';
import { Match } from '../../src/match.ts';
import { roomSnapshot } from '../../src/room-snapshot.ts';
import { seededRng } from '../../src/rng.test-util.ts';

export type Scenario = 'auction' | 'debt' | 'trade';

export interface Fixture {
  readonly matchId: string;
  readonly seats: number;
  /** Seat token per engine seat (every seat is human). */
  readonly tokens: readonly string[];
  readonly state: MatchState;
}

const SEATS = 3;

function topOf(s: MatchState) {
  return s.interrupts[s.interrupts.length - 1];
}

/** Target states (spec #65 decision 2). */
export function reached(kind: Scenario, s: MatchState): boolean {
  if (s.status !== 'playing' || s.roundStart) return false;
  const top = topOf(s);
  if (kind === 'auction') {
    if (top?.kind !== 'auction' || top.high === null) return false;
    const open = top.eligible.filter((x) => !top.passed.includes(x) && x !== top.high?.seat);
    return open.length >= 1 && top.eligible.filter((x) => !top.passed.includes(x)).length >= 2;
  }
  if (kind === 'debt') {
    if (top?.kind !== 'debt') return false;
    return s.cells.some((c) => c.owner === top.debtor && c.mortgage === null && c.level === 0);
  }
  return top === undefined && Object.values(s.trades).some((o) => o.from === 0 && o.to === 1);
}

/** A TRADE_OFFER from seat 0 for one of seat 1's cells, the first price the engine accepts. */
function tradeOffer(m: Match): boolean {
  const s = m.state;
  const theirs = s.cells.find((c) => c.owner === 1 && c.level === 0 && c.mortgage === null);
  if (theirs === undefined) return false;
  const seat0 = s.seats[0];
  if (seat0 === undefined) return false;
  for (const bp of [10_000, 12_000, 14_000, 9_000]) {
    const price = s.config.board[theirs.index];
    const nominal = price !== undefined && 'price' in price ? (price.price as number) : 100;
    const cash = Math.floor((nominal * bp) / 10_000);
    if (cash > seat0.cash) continue;
    const r = m.submit(0, randomUUID(), {
      type: 'TRADE_OFFER',
      to: 1,
      give: { cash, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [theirs.index], jailPass: 0 },
    } as ClientIntent);
    if (r.ok) return true;
  }
  return false;
}

function explore(kind: Scenario, legal: ClientIntent[], pick: Rng): ClientIntent | undefined {
  // Auctions need a decline and then bids; trades need owners: favour those choices.
  const prefer = legal.filter((i) =>
    kind === 'auction'
      ? i.type === 'DECLINE_BUY' || i.type === 'BID'
      : i.type === 'BUY' || i.type === 'ROLL' || i.type === 'END_TURN',
  );
  const pool = prefer.length > 0 && pick.int(4) !== 0 ? prefer : legal;
  return pool[pick.int(pool.length)];
}

/**
 * Debts need high rents: seat 0 buys everything and builds on it; seats 1 and 2 buy two cells each (so a debtor
 * has something to mortgage) and decline the rest.
 */
function debtPolicy(
  m: Match,
  seat: SeatId,
  decision: string,
  legal: ClientIntent[],
  step: number,
  pick: Rng,
): ClientIntent | undefined {
  const s = m.state;
  const find = (...types: ClientIntent['type'][]) =>
    types.map((t) => legal.find((i) => i.type === t)).find((i) => i !== undefined);
  if (seat === 0) {
    if (decision === 'turn' && step % 3 === 0) {
      for (const c of s.cells.filter((x) => x.owner === 0)) {
        m.submit(0, randomUUID(), { type: 'BUILD_BASKET', cells: [c.index] } as ClientIntent);
      }
      // A build may have changed the decision; the next step asks again.
    }
    return (
      find('BUY') ??
      [...legal].reverse().find((i) => i.type === 'BID') ??
      find('ROLL') ??
      legal[pick.int(legal.length)]
    );
  }
  if (s.cells.filter((c) => c.owner === seat).length < 2) {
    return find('BUY', 'AUCTION_PASS', 'ROLL') ?? legal[pick.int(legal.length)];
  }
  return find('DECLINE_BUY', 'AUCTION_PASS', 'ROLL') ?? legal[pick.int(legal.length)];
}

/** Plays from `seed` until `kind` is reached; null if this seed does not get there. */
function play(kind: Scenario, seed: number): Match | null {
  const rng = seededRng(seed);
  const order = Array.from({ length: SEATS }, (_, i) => `human-${i}`);
  const m = Match.start(dealStart(matchSetup(SEATS), order, rng), rng);
  const pick = seededRng(seed + 7919);
  for (let step = 0; step < 3000; step++) {
    m.advance();
    const s = m.state;
    if (s.status === 'finished') return null;
    if (reached(kind, s)) return m;
    if (kind === 'trade' && topOf(s) === undefined && s.status === 'playing' && step > 40) {
      if (tradeOffer(m) && reached(kind, m.state)) return m;
    }
    const p = pendingDecisions(s).find((x) => x.decision.kind !== 'tradeReply');
    if (p === undefined) return null;
    const legal = legalOptions(s, p.seat, p.decision).filter(
      (i) => i.type !== 'DECLARE_BANKRUPTCY' && i.type !== 'FORFEIT',
    );
    const intent =
      kind === 'debt'
        ? debtPolicy(m, p.seat, p.decision.kind, legal, step, pick)
        : explore(kind, legal, pick);
    if (intent === undefined) return null;
    m.submit(p.seat, randomUUID(), intent);
  }
  return null;
}

export function findScenario(kind: Scenario): Match {
  for (let seed = 1; seed < 500; seed++) {
    const m = play(kind, seed * 31 + kind.length);
    if (m !== null) return m;
  }
  throw new Error(`no seed reaches ${kind}`);
}

/**
 * Writes the match as a live match of `machineId` with an expired lease. Open offers keep `tradeLeftMs` of their TTL
 * in the room snapshot (default: their full TTL).
 */
export async function writeFixture(
  db: Db,
  machineId: string,
  m: Match,
  opts: { readonly tradeLeftMs?: number } = {},
): Promise<Fixture> {
  const matchId = randomUUID();
  const tokens = Array.from({ length: SEATS }, () => randomBytes(32).toString('base64url'));
  await createMatch(db, {
    id: matchId,
    code: null,
    seats: SEATS,
    settings: { protocolVersion: PROTOCOL_VERSION, seats: SEATS },
    ownerMachine: machineId,
    leaseUntil: new Date(Date.now() - 1000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(
    db,
    matchId,
    tokens.map((t, seat) => ({ seat, userId: null, tokenHash: hashToken(t), botLevel: null })),
    new Date(),
  );
  const r = await appendActions(db, matchId, machineId, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: roomSnapshot({
      clockMs: 0,
      auctionsSeen: 1,
      trades: Object.values(m.state.trades).map(
        (o) => [o.id, opts.tradeLeftMs ?? o.ttlMs] as const,
      ),
      turnCharge: { turnId: -1, ms: 0 },
    }),
  });
  if (!r.ok) throw new Error('fixture write conflict');
  return { matchId, seats: SEATS, tokens, state: m.state };
}

export type { SeatId };
