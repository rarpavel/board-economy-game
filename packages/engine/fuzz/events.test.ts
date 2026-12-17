/**
 * Domain events on fuzzed matches (#151, D84): after every accepted action the money events explain the cash
 * change and no viewer's projected events carry hidden data. FUZZ_MATCHES / FUZZ_SEED as in invariants.test.ts.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DomainEventType } from '../src/types/events.ts';
import { playMatch } from './driver.ts';
import { checkEventProjection, checkEvents, viewersOf } from './event-checks.ts';

const MATCHES = Number(process.env['FUZZ_MATCHES'] ?? 100);
const SEED = process.env['FUZZ_SEED'];
const MAX_ACTIONS = 6000;

function runMatch(seed: number, seen: Set<DomainEventType>): void {
  let step = 0;
  try {
    playMatch(seed, MAX_ACTIONS, (st) => {
      step += 1;
      if (!st.result.ok) return;
      const { state, events } = st.result;
      checkEvents(st.prev, state, events);
      for (const v of viewersOf(state)) checkEventProjection(state, events, v);
      for (const e of events) seen.add(e.type);
    });
  } catch (e) {
    throw new Error(`FUZZ_SEED=${seed}, action ${step}: ${String(e)}`, { cause: e });
  }
}

describe('domain events (D84)', () => {
  it(
    `fuzz: ${SEED ? `seed ${SEED}` : `${MATCHES} matches`} keep the event rules`,
    () => {
      const seen = new Set<DomainEventType>();
      if (SEED !== undefined) {
        runMatch(Number(SEED), seen);
        return;
      }
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), (seed) => runMatch(seed, seen)),
        { numRuns: MATCHES },
      );
      // Kinds the golden corpus does not cover are reached here.
      for (const t of [
        'AUCTION_PASSED',
        'TRADE_OFFERED',
        'TRADE_ACCEPTED',
        'TRADE_REJECTED',
        'TRADE_CANCELLED',
        'TRADE_EXPIRED',
        'TRADE_CLOSED',
        'SURRENDERED',
        'ROLE_OFFERED',
        'ROLE_PICKED',
        'LAST_ROUND',
        'MORTGAGED',
        'REDEEMED',
      ] as const) {
        expect(seen.has(t), t).toBe(true);
      }
    },
    MATCHES > 1000 ? 0 : 120_000,
  );
});
