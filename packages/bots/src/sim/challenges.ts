/**
 * Difficulty of the «Випробування» (spec §25 З950): plays every challenge many times with stand-ins for the person
 * and reports how often the goal is reached. `lucky` presses whatever is offered and must rarely win; `newbie`
 * follows the game's hints; `thoughtful` plays for the goal. Run: `pnpm --filter @rollisle/bots challenges [matches]`.
 */
import {
  capitalOf,
  type CellIndex,
  type GroupId,
  type MatchState,
  type SeatId,
} from '@rollisle/engine';
import {
  challengeStatus,
  CHALLENGE_YOU,
  CHALLENGES,
  layChallenge,
  type Challenge,
  type ChallengeTable,
} from '@rollisle/protocol/challenges';
import { bpCeil, cash, GROUP_IDS, groupCells, groupOf, nominal, owned, ownerOf } from '../board.ts';
import { BOTS_CONFIG } from '../config.ts';
import { createBot } from '../create.ts';
import { createMediumLikeBot, MEDIUM_DEFAULTS, type MediumParams } from '../medium.ts';
import { option } from '../tactics.ts';
import type { Bot, BotInput, ClientIntent, Rng } from '../types.ts';
import { runMatch } from './match.ts';
import { createNewbieBot } from './newbie.ts';
import { seededRng } from './rng.ts';

export type Person = 'lucky' | 'newbie' | 'thoughtful';
export const PERSONS: readonly Person[] = ['lucky', 'newbie', 'thoughtful'];

/** Presses any of the offered buttons. */
function createLuckyBot(): Bot {
  return {
    level: 'easy',
    decide: (input) => input.legal[input.rng.int(input.legal.length)] as ClientIntent,
  };
}

/** Clears mortgages first, cheapest first, and buys nothing. */
function createDebtorBot(): Bot {
  const base = createMediumLikeBot('medium', MEDIUM_DEFAULTS);
  return {
    level: 'medium',
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      if (d.kind === 'auction')
        return option(input, 'AUCTION_PASS') ?? (input.legal[0] as ClientIntent);
      if (d.kind !== 'turn') return base.decide(input);
      if (d.phase === 'awaitBuy')
        return option(input, 'DECLINE_BUY') ?? (input.legal[0] as ClientIntent);
      const mortgaged = input.view.cells
        .filter((x) => x.owner === input.seat && x.mortgage !== null)
        .sort((a, b) => nominal(input.config, a.index) - nominal(input.config, b.index));
      for (const x of mortgaged) {
        const redeem: ClientIntent = { type: 'REDEEM', cell: x.index };
        if (input.isLegal(redeem) && cash(input.view, input.seat) > 0) return redeem;
      }
      return input.legal[0] as ClientIntent;
    },
  };
}

/**
 * Collects a group by swaps, as the easy bots take them (1.2× of what they give): any cell outside the group plus the
 * difference in cash; short of cash it mortgages a cell of the group it is after.
 */
function createTraderBot(): Bot {
  const base = createMediumLikeBot('medium', { ...MEDIUM_DEFAULTS, buyReserve: 230 });
  return {
    level: 'medium',
    decide(input: BotInput): ClientIntent {
      const { view, config, seat } = input;
      const d = input.decision;
      if (d.kind !== 'turn' || d.phase !== 'preRoll') return base.decide(input);
      const missing = (g: GroupId): CellIndex[] =>
        groupCells(config, g).filter((x) => ownerOf(view, x) !== seat);
      const groups = GROUP_IDS.filter((g) => missing(g).length < 3).sort(
        (a, b) =>
          missing(a).length * config.groups[a].price - missing(b).length * config.groups[b].price,
      );
      for (const g of groups) {
        for (const want of missing(g)) {
          const to = ownerOf(view, want);
          if (to === null) continue;
          const price = bpCeil(nominal(config, want), 12000);
          const spare = owned(view, config, seat)
            .filter((x) => groupOf(config, x) !== g && nominal(config, x) <= price * 1.4)
            .sort((a, b) => nominal(config, b) - nominal(config, a));
          for (const cells of [...spare.map((x) => [x]), []]) {
            const cashPart = Math.max(0, price - cells.reduce((n, x) => n + nominal(config, x), 0));
            const offer: ClientIntent = {
              type: 'TRADE_OFFER',
              to,
              give: { cash: cashPart, cells, jailPass: 0 },
              get: { cash: 0, cells: [want], jailPass: 0 },
            };
            if (input.isLegal(offer)) return offer;
          }
          for (const x of groupCells(config, g)) {
            const mortgage: ClientIntent = { type: 'MORTGAGE', cell: x };
            if (missing(g).length === 1 && input.isLegal(mortgage)) return mortgage;
          }
        }
      }
      return input.legal[0] as ClientIntent;
    },
  };
}

/** `habits` replaces what the player for the goal keeps in hand; the debtor and the trader have ways of their own. */
export function person(kind: Person, c: ChallengeTable, habits: Partial<MediumParams> = {}): Bot {
  if (kind === 'lucky') return createLuckyBot();
  if (kind === 'newbie') return createNewbieBot();
  if (c.goal.kind === 'group') return createTraderBot();
  if (c.goal.kind === 'debtFree') return createDebtorBot();
  if (c.goal.kind === 'levels')
    return createMediumLikeBot('medium', {
      ...MEDIUM_DEFAULTS,
      buildReserve: 60,
      buyReserve: 400,
      ...habits,
    });
  return createMediumLikeBot('medium', { ...MEDIUM_DEFAULTS, ...habits });
}

export interface ChallengeRate {
  readonly won: number;
  readonly matches: number;
  /** Average round the winning runs ended in, ×10. */
  readonly round10: number;
  /** Average real time of a run, seconds. */
  readonly sec: number;
}

export function playChallenge(
  c: Challenge,
  kind: Person,
  matches: number,
  seed = 1,
): ChallengeRate {
  return playTable(c, matches, (i) => ({
    you: person(kind, c),
    rng: seededRng(seed * 1_000_003 + i),
  }));
}

/** Plays the table `matches` times; `run` gives the person and the randomness of each. */
export function playTable(
  c: ChallengeTable,
  matches: number,
  run: (i: number) => { readonly you: Bot; readonly rng: Rng },
): ChallengeRate {
  let won = 0;
  let rounds = 0;
  let sec = 0;
  for (let i = 0; i < matches; i++) {
    const { you, rng } = run(i);
    const status = (s: MatchState) =>
      challengeStatus(c, s, s.config.board, (seat: SeatId) => capitalOf(s, seat));
    const played = runMatch(
      {
        players: 1 + c.rivals.length,
        limitMin: 90,
        bots: [you, ...c.rivals.map(() => createBot(c.bots))],
        roles: [c.you.role, ...c.rivals.map((r) => r.role)],
        table: { humans: [CHALLENGE_YOU], newcomers: [] },
        tempo: 'noTimers',
        thinkSec: [6, ...c.rivals.map(() => 2)],
        lay: (s) => layChallenge(s, c),
        stop: (s) => status(s) !== 'open',
      },
      rng,
    );
    if (played.rejections.length > 0) throw new Error(played.rejections[0]);
    if (status(played.state) === 'won') {
      won += 1;
      rounds += played.state.round;
    }
    sec += played.realSec;
  }
  return {
    won,
    matches,
    round10: won === 0 ? 0 : Math.round((10 * rounds) / won),
    sec: Math.round(sec / matches),
  };
}

if (process.argv[1]?.endsWith('challenges.ts') === true) {
  const matches = Number(process.argv[2] ?? 400);
  const only = process.argv[3];
  console.log(`bots ${BOTS_CONFIG.version}, ${matches} matches per cell`);
  for (const c of CHALLENGES) {
    if (only !== undefined && c.id !== only) continue;
    const cells = PERSONS.map((k) => {
      const r = playChallenge(c, k, matches);
      return `${k} ${((100 * r.won) / matches).toFixed(1)}% (r${(r.round10 / 10).toFixed(1)}, ${r.sec}s)`;
    });
    console.log(`${c.id.padEnd(9)} ${c.difficulty.padEnd(7)} ${cells.join('  ')}`);
  }
}
