/**
 * Entry point of the game server for client end-to-end tests that need known dice (Playwright `scripted` project):
 * the same server as `main.ts` with `scriptedRng` (every roll is 1 + 2, shuffles keep their order). Never used in
 * production: the deploy starts `main.ts`, which always uses the OS CSPRNG (AGENTS.md MUST: randomness only via
 * crypto.randomInt on the server).
 */
import { createServer } from 'node:http';
import type { Die } from '@rollisle/engine';
import { MatchRoom } from './match-room.ts';
import { rollDie, scriptedRng, type RoomRng } from './random.ts';
import { nickRandom } from './auth/nick.ts';

MatchRoom.rng = scriptedRng();
// The same guest nick on every run («{noun 7} 0007»): the visual baselines show it.
nickRandom.fn = (n) => Math.min(7, n - 1);
await import('./main.ts');

/**
 * Scenario audit r5 group 7 H-1 (spec §25 З372): the scripted dice never bring a debt, so a client test can ask this
 * e2e-only server, on 127.0.0.1 only, for one: POST /e2e/debt with a match id as the body sets that match, still in its first round, so that
 * seat 0, on its turn before the roll, has 60 and the next roll (4 + 5) lands on a holding with three levels. The
 * rent (288) is then a real debt reached by the rules from the roll on, with holdings of its own to mortgage. The
 * state is changed in place, outside the journal: nothing here is ever started by the deploy (`main.ts`).
 */
interface Hooked {
  readonly roomId: string;
  /** The room's settings; `RoomTimers` reads the same object when it arms the debt timer. */
  readonly setup: { settings: { debtTimerSec: number } } | undefined;
  readonly match: {
    state: {
      readonly round: number;
      readonly status: string;
    };
    current: E2eState;
    rng: RoomRng;
  } | null;
  afterChange(batches: readonly unknown[]): void;
}
interface E2eState {
  cells: {
    owner: number | null;
    level: number;
    mortgage: unknown;
    builtAtGlobalTurn: number | null;
  }[];
  seats: { seat: number; cash: number; position: number; doublesInTurn: number; jail: unknown }[];
  interrupts: unknown[];
  round: number;
  lastRound: boolean;
  lastRoundEnds: number | null;
  globalEvent: unknown;
  cardChoice: unknown;
  globalTurn: number;
  turn: unknown;
  deck: { drawPile: string[]; discard: string[] };
}

/** The debt timer of a match the hook set up, s (the product's is 60). */
const E2E_DEBT_SEC = 180;

function debtScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing' || match.state.round !== 1) return 'not in its first round';
  const s = structuredClone(match.current);
  const own: Record<number, [number, number]> = {
    9: [0, 0],
    10: [0, 0],
    5: [0, 0],
    1: [0, 0],
    13: [1, 3],
    14: [1, 2],
    15: [1, 2],
  };
  for (const [cell, [owner, level]] of Object.entries(own)) {
    const c = s.cells[Number(cell)];
    if (c === undefined) return `no cell ${cell}`;
    Object.assign(c, { owner, level, mortgage: null, builtAtGlobalTurn: level > 0 ? 0 : null });
  }
  s.interrupts = [];
  s.cardChoice = null;
  s.globalTurn += 1;
  s.turn = {
    seat: 0,
    phase: 'preRoll',
    rollsThisTurn: 0,
    lastRoll: null,
    pendingExtraRoll: false,
    turnId: s.globalTurn,
  };
  for (const seat of s.seats) {
    seat.doublesInTurn = 0;
    if (seat.seat === 0) Object.assign(seat, { cash: 60, position: 4, jail: null });
  }
  match.current = s;
  // A client test walks the open debt through many screen states (offer-terms-in-view: 4 sizes × 5 text scales); on
  // a slow runner that took ~72 s and the 60 s debt timer gave the seat to a bot under the test. The layout under
  // test does not depend on the timer's length, so this match alone gets 180 s (the same m:ss width); the product
  // default (deal.ts) is not touched.
  if (room.setup !== undefined) room.setup.settings.debtTimerSec = E2E_DEBT_SEC;
  const dice = [4, 5];
  const rng = MatchRoom.rng;
  match.rng = {
    int: (n) => rng.int(n),
    die: () => (dice.shift() as Die | undefined) ?? rollDie(rng),
  };
  room.afterChange([]);
  return 'ok';
}

/**
 * UI re-audit r8 M5 (spec §25 З399): the scripted dice never send a player to quarantine either. POST /e2e/jail with a
 * match id puts seat 0, on its turn before the roll in the first round, in quarantine (cell 8, first try), so the client
 * shows the jail card with «Кинути на дубль». Changed in place, outside the journal, as the debt above.
 */
function jailScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing' || match.state.round !== 1) return 'not in its first round';
  const s = structuredClone(match.current);
  s.interrupts = [];
  s.cardChoice = null;
  s.globalTurn += 1;
  s.turn = {
    seat: 0,
    phase: 'preRoll',
    rollsThisTurn: 0,
    lastRoll: null,
    pendingExtraRoll: false,
    turnId: s.globalTurn,
  };
  for (const seat of s.seats) {
    seat.doublesInTurn = 0;
    if (seat.seat === 0) Object.assign(seat, { position: 8, jail: { turnsServed: 0 } });
  }
  match.current = s;
  room.afterChange([]);
  return 'ok';
}

/**
 * UI re-audit r9 M3 (spec §25 З416): seat 0, before its roll, three cells short of the event cell 18 with card 2 (a
 * choice) on top of the deck. The scripted dice (1 + 2) take it there, so the card and its timer come as in play.
 * Backlog A03 (spec §25 З419): /e2e/choice-pay does the same with card 5 («Заплатиш банку …» or «Пропускаєш …»).
 */
const choiceScenario =
  (card: string) =>
  (matchId: string): string => {
    const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
    const match = room?.match ?? null;
    if (room === undefined || match === null) return `no match ${matchId}`;
    if (match.state.status !== 'playing' || match.state.round !== 1)
      return 'not in its first round';
    const s = structuredClone(match.current);
    s.interrupts = [];
    s.cardChoice = null;
    s.globalTurn += 1;
    s.turn = {
      seat: 0,
      phase: 'preRoll',
      rollsThisTurn: 0,
      lastRoll: null,
      pendingExtraRoll: false,
      turnId: s.globalTurn,
    };
    for (const seat of s.seats) {
      seat.doublesInTurn = 0;
      if (seat.seat === 0) Object.assign(seat, { position: 15, jail: null });
    }
    s.deck = {
      drawPile: [card, ...s.deck.drawPile.filter((c) => c !== card)],
      discard: s.deck.discard.filter((c) => c !== card),
    };
    match.current = s;
    room.afterChange([]);
    return 'ok';
  };

/**
 * Scenario audit r7 group 7 H-2 (spec §25 З417): seat 0, before its roll, three cells short of cell 13, whose name in
 * the Ukrainian skin is one of the longest («Медоварня «Бортник»»). The scripted dice (1 + 2) bring its buy card.
 */
function longNameScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing' || match.state.round !== 1) return 'not in its first round';
  const s = structuredClone(match.current);
  const cell = s.cells[13];
  if (cell === undefined || cell.owner !== null) return 'cell 13 is not for sale';
  s.interrupts = [];
  s.cardChoice = null;
  s.globalTurn += 1;
  s.turn = {
    seat: 0,
    phase: 'preRoll',
    rollsThisTurn: 0,
    lastRoll: null,
    pendingExtraRoll: false,
    turnId: s.globalTurn,
  };
  for (const seat of s.seats) {
    seat.doublesInTurn = 0;
    if (seat.seat === 0) Object.assign(seat, { position: 10, jail: null });
  }
  match.current = s;
  room.afterChange([]);
  return 'ok';
}

/**
 * Backlog A20 (scenario audit r6 group 7 M-2, spec §25 З418): the scripted dice never give a full group in a test's
 * time. POST /e2e/build with a match id gives seat 0, on its turn before the roll in the first round, groups A and B
 * (cells 1, 3, 4, 9, 10, 11, no levels) and 1 500, so «Будувати» opens a basket with six «+». Changed in place,
 * outside the journal, as the debt above.
 */
function buildScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing' || match.state.round !== 1) return 'not in its first round';
  const s = structuredClone(match.current);
  for (const cell of [1, 3, 4, 9, 10, 11]) {
    const c = s.cells[cell];
    if (c === undefined) return `no cell ${cell}`;
    Object.assign(c, { owner: 0, level: 0, mortgage: null, builtAtGlobalTurn: null });
  }
  s.interrupts = [];
  s.cardChoice = null;
  s.globalTurn += 1;
  s.turn = {
    seat: 0,
    phase: 'preRoll',
    rollsThisTurn: 0,
    lastRoll: null,
    pendingExtraRoll: false,
    turnId: s.globalTurn,
  };
  for (const seat of s.seats) {
    seat.doublesInTurn = 0;
    if (seat.seat === 0) Object.assign(seat, { cash: 1500, position: 0, jail: null });
  }
  match.current = s;
  room.afterChange([]);
  return 'ok';
}

/**
 * Backlog A11 (UI re-audit r7 L7, spec §25 З420): seat 0 in the last round, with the round's event on and 40 in cash,
 * before its roll three cells short of cell 13 (price over 40). The scripted dice bring a buy card it cannot pay for,
 * under the event line and the last round's banner. Changed in place, outside the journal, as the debt above.
 */
function lastShortScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing' || match.state.round !== 1) return 'not in its first round';
  const s = structuredClone(match.current);
  const cell = s.cells[13];
  if (cell === undefined || cell.owner !== null) return 'cell 13 is not for sale';
  s.interrupts = [];
  s.cardChoice = null;
  s.globalTurn += 1;
  s.turn = {
    seat: 0,
    phase: 'preRoll',
    rollsThisTurn: 0,
    lastRoll: null,
    pendingExtraRoll: false,
    turnId: s.globalTurn,
  };
  s.lastRound = true;
  s.lastRoundEnds = s.round;
  s.globalEvent = {
    cardId: 'G4',
    mod: { kind: 'propertyRentMult', multBp: 12500 },
    drawnBy: null,
    expiresAtEndOfRound: s.round + 1,
  };
  for (const seat of s.seats) {
    seat.doublesInTurn = 0;
    if (seat.seat === 0) Object.assign(seat, { cash: 40, position: 10, jail: null });
  }
  match.current = s;
  room.afterChange([]);
  return 'ok';
}

/**
 * Spec §25 З950: a challenge whose rounds are over. POST /e2e/late with a match id moves the match to round 60, past
 * the last round of any challenge. Changed in place, as the debt above.
 */
function lateScenario(matchId: string): string {
  const room = ([...MatchRoom.live] as unknown as Hooked[]).find((r) => r.roomId === matchId);
  const match = room?.match ?? null;
  if (room === undefined || match === null) return `no match ${matchId}`;
  if (match.state.status !== 'playing') return 'not playing';
  match.current = { ...structuredClone(match.current), round: 60 };
  room.afterChange([]);
  return 'ok';
}

const HOOKS: Record<string, (matchId: string) => string> = {
  '/e2e/debt': debtScenario,
  '/e2e/jail': jailScenario,
  '/e2e/choice': choiceScenario('2'),
  '/e2e/choice-pay': choiceScenario('5'),
  '/e2e/long-name': longNameScenario,
  '/e2e/build': buildScenario,
  '/e2e/last-short': lastShortScenario,
  '/e2e/late': lateScenario,
};

const hookPort = Number(process.env['PORT'] || 2567) + 1000;
createServer((req, res) => {
  let body = '';
  req.on('data', (chunk: Buffer) => (body += chunk.toString()));
  req.on('end', () => {
    const hook =
      req.method === 'POST'
        ? Object.hasOwn(HOOKS, req.url ?? '')
          ? HOOKS[req.url ?? '']
          : undefined
        : undefined;
    const ok = hook !== undefined;
    const out = hook !== undefined ? hook(body.trim()) : 'not found';
    res.writeHead(ok && out === 'ok' ? 200 : ok ? 409 : 404, { 'content-type': 'text/plain' });
    res.end(out);
  });
})
  // A taken port leaves the game server running: only the tests that post to a hook need it.
  .on('error', (e) => console.warn(`e2e hook off: ${e.message}`))
  .listen(hookPort, '127.0.0.1');
