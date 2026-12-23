// Tech-lead audit r1 M3: the client and the bots repeat the engine's rule arithmetic (rent, value, redeem, build price,
// liquidation, capital) to show it on cards and to plan moves, because the engine does not export it. A rule change in
// the engine (D188) must change those copies too, or a card shows one rent and the player pays another. This test
// replays bot matches and compares every copy with the engine's own function on every state, as the client and the
// bots see it (the projection for a seat). It also checks that the client's trade draft accepts every offer that the
// engine accepted.
import { describe, expect, it } from 'vitest';
import { project, reduce } from '../../packages/engine/src/index.ts';
import type { MatchState } from '../../packages/engine/src/index.ts';
import {
  capital,
  cellValue,
  liquidationValue,
  redeemCost,
  type DraftState,
} from '../../packages/engine/src/rules/core.ts';
import { rent } from '../../packages/engine/src/rules/property.ts';
import { upgradePrice } from '../../packages/engine/src/rules/build.ts';
import * as bots from '../../packages/bots/src/board.ts';
import { createEasyBot, createMediumBot } from '../../packages/bots/src/index.ts';
import { runMatch } from '../../packages/bots/src/sim/match.ts';
import { seededRng } from '../../packages/bots/src/sim/rng.ts';
import type { Config, State } from '../../packages/client/src/board/model.ts';
import { cellRent } from '../../packages/client/src/match/why.ts';
import * as manage from '../../packages/client/src/match/manage.ts';
import * as trade from '../../packages/client/src/match/trade.ts';

/** 40 bot matches of 2–5 seats, about 5 s. Fewer missed the financier's free redeem (no such mortgage came up). */
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

interface Diff {
  readonly check: string;
  readonly engine: number;
  readonly copy: number;
  readonly where: string;
}

function compareMatch(seed: number): { diffs: Diff[]; states: number; trades: string[] } {
  const players = 2 + (seed % 4);
  const seats = Array.from({ length: players }, (_, i) =>
    (seed + i) % 3 === 0 ? createEasyBot() : createMediumBot(),
  );
  const run = runMatch({ players, limitMin: 30, bots: seats }, seededRng(seed));
  const diffs: Diff[] = [];
  const trades: string[] = [];
  let states = 0;
  let s: MatchState | null = null;
  for (const a of run.journal) {
    const before: MatchState | null = s;
    // The first action creates the match from no state, as in the bots' own simulator.
    const r = reduce(s as MatchState, a);
    if (!r.ok) throw new Error(`seed ${seed}: replay rejected ${r.error}`);
    if (before !== null && (a.type === 'TRADE_OFFER' || a.type === 'TRADE_COUNTER')) {
      const to = a.type === 'TRADE_OFFER' ? a.to : (before.trades[a.offerId]?.from ?? null);
      if (to !== null) {
        const view = project(before, { kind: 'seat', seat: a.by }) as unknown as State;
        const draft = {
          from: a.by,
          to,
          give: { cash: a.give.cash, cells: a.give.cells, jailPass: a.give.jailPass ?? 0 },
          get: { cash: a.get.cash, cells: a.get.cells, jailPass: a.get.jailPass ?? 0 },
        };
        const problems = trade
          .checkDraft(view, before.config as unknown as Config, draft)
          .problems.filter((p) => p.kind !== 'lastRound');
        if (problems.length > 0)
          trades.push(`seed ${seed} seq ${before.seq}: ${JSON.stringify(problems)}`);
      }
    }
    s = r.state;
    states += 1;
    if (s.status !== 'playing') continue;
    const st = s;
    // The engine's rule functions read the same state through its draft type.
    const ds = st as unknown as DraftState;
    const where = (extra: string): string => `seed ${seed} seq ${st.seq} ${extra}`;
    const cmp = (check: string, engine: number, copy: number, extra: string): void => {
      if (engine !== copy) diffs.push({ check, engine, copy, where: where(extra) });
    };
    const viewer = st.seats.find((p) => p.status === 'active')?.seat ?? 0;
    const projected = project(st, { kind: 'seat', seat: viewer });
    const view = projected as unknown as State;
    const config = st.config as unknown as Config;
    for (let c = 0; c < st.config.board.length; c++) {
      const kind = st.config.board[c]?.kind;
      if (kind !== 'property' && kind !== 'infra') continue;
      const cell = st.cells[c];
      if (cell === undefined) continue;
      cmp('client why.cellRent', rent(ds, c), cellRent(view, config, c), `cell ${c}`);
      cmp(
        'client trade.cellValue',
        cellValue(ds, c),
        trade.cellValue(view, config, c),
        `cell ${c}`,
      );
      cmp('bots cellValue', cellValue(ds, c), bots.cellValue(projected, st.config, c), `cell ${c}`);
      const owner = cell.owner;
      if (owner === null) continue;
      cmp(
        'client manage.redeemCost',
        redeemCost(ds, c, owner),
        manage.redeemCost(view, config, c),
        `cell ${c}`,
      );
      cmp(
        'bots redeemCost',
        redeemCost(ds, c, owner),
        bots.redeemCost(projected, st.config, c),
        `cell ${c}`,
      );
      const def = st.config.board[c];
      if (def?.kind !== 'property') continue;
      for (const fair of [false, true]) {
        for (const token of [false, true]) {
          cmp(
            'client manage.upgradePrice',
            upgradePrice(ds, owner, def.group, fair, token),
            manage.upgradePrice(view, config, owner, def.group, fair, token),
            `cell ${c} fair ${fair} token ${token}`,
          );
        }
      }
      // The bots plan with the plain price (no «Ярмарок», no «Толока»), which is the most a level can cost.
      cmp(
        'bots upgradePrice',
        upgradePrice(ds, owner, def.group, false, false),
        bots.upgradePrice(projected, st.config, owner, def.group),
        `cell ${c}`,
      );
    }
    for (const p of st.seats) {
      if (p.status !== 'active') continue;
      const at = `seat ${p.seat}`;
      cmp(
        'client manage.liquidationValue',
        liquidationValue(ds, p.seat),
        manage.liquidationValue(view, config, p.seat),
        at,
      );
      cmp(
        'bots liquidationValue',
        liquidationValue(ds, p.seat),
        bots.liquidationValue(projected, st.config, p.seat),
        at,
      );
      cmp('bots capital', capital(ds, p.seat), bots.capital(projected, st.config, p.seat), at);
    }
  }
  return { diffs, states, trades };
}

describe('rule arithmetic copies match the engine (tech-lead audit r1 M3)', () => {
  it.each(SEEDS)('bot match %i', (seed) => {
    const { diffs, states, trades } = compareMatch(seed);
    expect(states).toBeGreaterThan(50);
    expect(diffs.slice(0, 5)).toEqual([]);
    expect(trades.slice(0, 5)).toEqual([]);
  });
});
