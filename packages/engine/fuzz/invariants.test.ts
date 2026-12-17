/**
 * Invariants of engine-draft v9 §6 as named properties, checked after every action of fuzzed matches (#32).
 *
 * `pnpm --filter @rollisle/engine test` runs a CI sample; `pnpm --filter @rollisle/engine fuzz` runs 10 000
 * matches (FUZZ_MATCHES overrides). A violation prints the seed and the action number; the driver is deterministic
 * per seed, so FUZZ_SEED=<seed> replays the match and the action number is the shortest failing prefix.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { project, type Viewer } from '../src/project.ts';
import { reduce } from '../src/reduce.ts';
import { upgradePrice } from '../src/rules/build.ts';
import { capital, fullGroup, groupOf, holdsAssets, type DraftState } from '../src/rules/core.ts';
import { createRulesetConfig } from '../src/config.ts';
import type { Action } from '../src/types/actions.ts';
import type { GroupId, RoleId, SeatId } from '../src/types/config.ts';
import type { MatchState } from '../src/types/state.ts';
import { playMatch, type Step } from './driver.ts';

const MATCHES = Number(process.env['FUZZ_MATCHES'] ?? 150);
const SEED = process.env['FUZZ_SEED'];
const MAX_ACTIONS = 6000;

const d = (s: MatchState): DraftState => s as unknown as DraftState;
const sumCash = (s: MatchState): number => s.seats.reduce((v, p) => v + p.cash, 0);

/** Actions after which, in the last round, the actor's capital may not grow (inv. 5; reference INV5 list). */
const INV5 = new Set<Action['type']>([
  'BUILD',
  'BUILD_BASKET',
  'SELL_UPGRADE',
  'MORTGAGE',
  'REDEEM',
  'JAIL_PAY',
  'JAIL_USE_PASS',
  'END_TURN',
  'DECLINE_BUY',
  'BUY',
  'AUCTION_PASS',
  'TRADE_OFFER',
  'TRADE_REJECT',
  'TRADE_CANCEL',
  'TRADE_COUNTER',
]);

class Violation extends Error {}
function inv(name: string, cond: boolean, detail = ''): void {
  if (!cond) throw new Violation(`invariant ${name} ${detail}`);
}

/** Every §6 invariant that one accepted step must keep. */
function checkStep(step: Step): void {
  const { prev, action, result } = step;
  if (!result.ok) {
    // §0: a rejection carries no state (and the reducer never mutates its input; see rules.test.ts).
    inv('0-reject-has-no-state', !('state' in result));
    return;
  }
  const s = result.state;
  // 1. Money: P2P transfers keep the sum; only the bank changes it.
  if (prev !== null) {
    inv('1-money', sumCash(s) - sumCash(prev) === step.bankPaidOut, `${action.type}`);
  }
  // 2. Money is integer and never negative.
  for (const p of s.seats)
    inv('2-cash-int', Number.isSafeInteger(p.cash) && p.cash >= 0, `seat ${p.seat}`);
  // 3. One owner per cell; level > 0 => whole group of that owner and not mortgaged; free cells are clean.
  for (const c of s.cells) {
    if (c.owner === null)
      inv('3-free-cell-clean', c.level === 0 && c.mortgage === null, `cell ${c.index}`);
    if (c.level > 0) {
      const g = groupOf(d(s), c.index) as GroupId;
      inv('3-level-full-group', c.owner !== null && fullGroup(d(s), g, c.owner), `cell ${c.index}`);
      inv('3-level-not-mortgaged', c.mortgage === null, `cell ${c.index}`);
    }
  }
  // 4. A seat that is out owns nothing and has no cash once its lots are sold (D261).
  for (const p of s.seats) {
    if (holdsAssets(d(s), p.seat)) continue;
    const lotsPending = s.interrupts.some(
      (x) =>
        (x.kind === 'liquidation' && x.debtor === p.seat) ||
        (x.kind === 'auction' &&
          x.proceedsTo.kind === 'liquidation' &&
          x.proceedsTo.debtor === p.seat),
    );
    if (lotsPending) continue;
    inv('4-out-cash-zero', p.cash === 0, `seat ${p.seat}`);
    inv(
      '4-out-owns-nothing',
      s.cells.every((c) => c.owner !== p.seat),
      `seat ${p.seat}`,
    );
  }
  // 5. Last round: the listed actions never raise the actor's capital (D229 exceptions are not listed). Exception
  // "rent/events": a liquidation creditor is paid the debt (rent) from a lot that closes on its own pass.
  if (prev !== null && prev.lastRound && action.by !== 'system' && INV5.has(action.type)) {
    const by = action.by;
    const paidAsCreditor =
      action.type === 'AUCTION_PASS' &&
      prev.interrupts.some(
        (x) => x.kind === 'liquidation' && x.creditor.kind === 'player' && x.creditor.seat === by,
      );
    if (s.status !== 'finished' && s.seats[by]?.status === 'active' && !paidAsCreditor) {
      inv(
        '5-last-round-capital',
        capital(d(s), by) <= capital(d(prev), by),
        `${action.type} by ${by}`,
      );
    }
  }
  // 10. An accepted trade moves at most one cell each way; «Торги» never take a bid above the cap.
  if (prev !== null && action.type === 'TRADE_ACCEPT') {
    const o = prev.trades[action.offerId];
    inv(
      '10-trade-one-cell',
      o !== undefined && o.give.cells.length <= 1 && o.get.cells.length <= 1,
    );
  }
  if (prev !== null && action.type === 'BID') {
    const au = prev.interrupts[prev.interrupts.length - 1];
    if (au?.kind === 'auction' && au.reason === 'cardTrade')
      inv(
        '10-torgy-cap',
        action.amount <= Math.floor((149 * au.nominal) / 100),
        `${action.amount}`,
      );
  }
  // C-13: building needs the whole group unmortgaged.
  if (prev !== null && (action.type === 'BUILD' || action.type === 'BUILD_BASKET')) {
    for (const c of s.cells) {
      if (c.level <= (prev.cells[c.index]?.level ?? 0)) continue;
      const g = groupOf(d(s), c.index);
      inv(
        'C13-build-unmortgaged',
        s.cells.every((x) => groupOf(d(s), x.index) !== g || x.mortgage === null),
        `cell ${c.index}`,
      );
    }
  }
  // Deck: 20 cards between draw pile, discard, passes in hand and the card being chosen; no duplicates.
  const passes = s.seats.reduce((v, p) => v + p.jailPasses, 0);
  const piles = [...s.deck.drawPile, ...s.deck.discard];
  inv(
    'deck-20',
    piles.length + passes + (s.cardChoice ? 1 : 0) === 20,
    `${piles.length}+${passes}`,
  );
  inv('deck-unique', new Set(piles).size === piles.length);
  inv('mini-6', s.globalMiniDeck.drawPile.length + s.globalMiniDeck.discard.length === 6);
  // 7. Projection hides what the viewer may not see: the spectator and the seat on turn.
  checkProjection(s, { kind: 'spectator' });
  if (s.turn !== null) checkProjection(s, { kind: 'seat', seat: s.turn.seat });
}

/** 7. No config, offer counter or deck order; only own trades and role picks; `passed` only for the auctioneer. */
function checkProjection(s: MatchState, viewer: Viewer): void {
  const v = project(s, viewer);
  const me = viewer.kind === 'seat' ? viewer.seat : null;
  const raw = v as unknown as Record<string, unknown>;
  inv('7-no-config', !('config' in raw) && !('lastOfferId' in raw));
  inv(
    '7-pile-sizes',
    typeof v.deck.drawPile === 'number' && typeof v.globalMiniDeck.drawPile === 'number',
  );
  inv(
    '7-own-trades',
    Object.values(v.trades).every((o) => me !== null && (o.from === me || o.to === me)),
  );
  const auctioneer = me !== null && s.seats[me]?.role === 'auctioneer';
  inv(
    '7-passed-auctioneer-only',
    auctioneer || v.interrupts.every((x) => x.kind !== 'auction' || x.passed === undefined),
  );
  if (v.rolePick !== null) {
    const keys = [...Object.keys(v.rolePick.offers), ...Object.keys(v.rolePick.picks)];
    inv(
      '7-own-role-pick',
      keys.every((k) => me !== null && Number(k) === me),
    );
  }
}

/** 6. Replaying the accepted actions gives the same state and the same projection for every viewer. */
function checkReplay(accepted: readonly Action[], final: MatchState): void {
  let s: MatchState | null = null;
  for (const a of accepted) {
    const r = reduce(s as MatchState, a);
    inv('6-replay-accepts', r.ok, a.type);
    if (r.ok) s = r.state;
  }
  inv('6-replay-state', JSON.stringify(s) === JSON.stringify(final));
  if (s === null) return;
  const viewers: Viewer[] = [
    { kind: 'spectator' },
    ...final.seats.map((p) => ({ kind: 'seat', seat: p.seat }) as const),
  ];
  for (const v of viewers) {
    inv('6-replay-projection', JSON.stringify(project(s, v)) === JSON.stringify(project(final, v)));
  }
}

/**
 * Plays one match and checks it. A violation names the seed and the action number where it happened: the match up
 * to that action is the minimal failing prefix (the driver is deterministic per seed), replayed by FUZZ_SEED.
 */
function runMatch(seed: number): boolean {
  let step = 0;
  try {
    const run = playMatch(seed, MAX_ACTIONS, (st) => {
      step += 1;
      checkStep(st);
    });
    checkReplay(run.accepted, run.final);
    return run.final.status === 'finished';
  } catch (e) {
    if (e instanceof Violation)
      throw new Violation(`${e.message} (FUZZ_SEED=${seed}, action ${step})`);
    throw new Error(`FUZZ_SEED=${seed}, action ${step}: ${String(e)}`, { cause: e });
  }
}

describe('engine invariants (engine-draft v9 §6)', () => {
  it(
    `fuzz: ${SEED ? `seed ${SEED}` : `${MATCHES} matches`} keep every invariant`,
    () => {
      if (SEED !== undefined) {
        runMatch(Number(SEED));
        return;
      }
      let finished = 0;
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), (seed) => {
          if (runMatch(seed)) finished += 1;
        }),
        { numRuns: MATCHES },
      );
      // Nearly every fuzzed match reaches the end (time, last standing or no humans).
      expect(finished).toBeGreaterThanOrEqual(MATCHES * 0.9);
    },
    MATCHES > 1000 ? 0 : 120_000,
  );

  it('9. upgradePrice is never below ceil(50% × level price) (D100)', () => {
    const groups: GroupId[] = ['A', 'B', 'C', 'D', 'E', 'F'];
    const roles: RoleId[] = [
      'builder',
      'negotiator',
      'auctioneer',
      'logist',
      'financier',
      'traveler',
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...groups),
        fc.constantFrom(...roles),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (g, role, g2, fair, token) => {
          const config = createRulesetConfig(40, 2);
          const s = {
            config,
            seats: [{ seat: 0 as SeatId, role }],
            globalEvent: g2
              ? { cardId: 'G2', mod: { kind: 'upgradePriceMult', multBp: 7500 } }
              : null,
          } as unknown as DraftState;
          const lp = config.groups[g].levelPrice;
          expect(upgradePrice(s, 0, g, fair, token)).toBeGreaterThanOrEqual(Math.ceil(lp / 2));
        },
      ),
    );
  });
});
