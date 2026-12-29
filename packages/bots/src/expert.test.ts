/** Spec §25 З900, З901 (D1160, D1161): the expert bot and its characters. */
import { describe, expect, it } from 'vitest';
import type { ProjectedState } from '@rollisle/engine';
import { BOT_STYLES } from './config.ts';
import { createBot } from './create.ts';
import { createExpertBot } from './expert.ts';
import { inputFor, own, started } from './helpers.test-util.ts';
import { cashQuote } from './quote.ts';
import { runMatch } from './sim/match.ts';
import { seededRng } from './sim/rng.ts';

const PRE_ROLL = { kind: 'turn', phase: 'preRoll' } as const;

describe('expert bot', () => {
  it('createBot makes it with its character; without one it is the builder', () => {
    for (const style of BOT_STYLES)
      expect(createBot('expert', style)).toMatchObject({ level: 'expert', style });
    expect(createBot('expert').style).toBe('builder');
    expect(createBot('medium', 'trader').style).toBeUndefined();
  });

  it('plays whole matches with every character: only legal moves, no errors', () => {
    for (const players of [2, 3, 4, 5]) {
      const run = runMatch(
        {
          players,
          limitMin: 20,
          tempo: 'normal',
          bots: Array.from({ length: players }, (_, i) =>
            createExpertBot(BOT_STYLES[i % BOT_STYLES.length]),
          ),
        },
        seededRng(900 + players),
      );
      expect(run.rejections).toEqual([]);
      expect(run.botErrors).toEqual([]);
      expect(run.state.status).toBe('finished');
    }
  });

  it('one level is not one player: over the same dice every character plays its own match', () => {
    const played = (style: (typeof BOT_STYLES)[number], seed: number): string =>
      JSON.stringify(
        runMatch(
          {
            players: 3,
            limitMin: 20,
            tempo: 'normal',
            bots: [createExpertBot(style), createBot('medium'), createBot('medium')],
          },
          seededRng(seed),
        ).journal,
      );
    // Two characters may agree for a whole short match; over a few of them they do not.
    const all = BOT_STYLES.map((style) => [1, 2, 3, 4].map((seed) => played(style, seed)).join());
    expect(new Set(all).size).toBe(3);
  });

  it('decides from its own projection only: what the room hides from the seat never reaches it', () => {
    const s = own(own(started(3), 0, [1, 3]), 1, [4]);
    const seen: string[] = [];
    const watch = (v: ProjectedState): ProjectedState =>
      new Proxy(v, {
        get(t, k, r) {
          if (typeof k === 'string') seen.push(k);
          return Reflect.get(t, k, r) as unknown;
        },
      });
    createExpertBot('trader').decide(inputFor(s, 0, PRE_ROLL, watch));
    expect(seen.length).toBeGreaterThan(0);
    const view = inputFor(s, 0, PRE_ROLL).view as unknown as Record<string, unknown>;
    // Every field it reads is one the seat's own projection has.
    expect([...new Set(seen)].filter((k) => !(k in view))).toEqual([]);
  });

  it('the «Запропонувати» button quotes a price this character takes', () => {
    const s = own(own(started(3), 0, [1, 3]), 1, [4]);
    for (const style of BOT_STYLES) {
      const price = cashQuote(
        {
          view: inputFor(s, 1, PRE_ROLL).view,
          config: s.config,
          bot: 1,
          level: 'expert',
          style,
          table: { humans: [0], newcomers: [] },
        },
        0,
        4,
      );
      // More than the nominal (70), and no more than the 67% rule lets a buyer pay (104); null = it wants more.
      if (price !== null) {
        expect(price).toBeGreaterThan(70);
        expect(price).toBeLessThanOrEqual(104);
      }
    }
  });
});
