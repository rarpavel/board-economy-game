import { createRulesetConfig } from '@rollisle/engine';
import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { DIM_ALPHA, drawHighlights, drawPlusPips, groupSiblings, modeToken } from './highlights.ts';
import { islandGeometry } from './island.ts';
import type { Config } from './model.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);
const groupOf = (g: string): number[] =>
  config.board.flatMap((d, i) => (d.kind === 'property' && d.group === g ? [i] : []));

interface Call {
  readonly op: 'poly' | 'circle' | 'fill' | 'stroke' | 'clear';
  readonly arg?: unknown;
}

/** Records the drawing calls a Graphics gets, in order. */
function recorder(): { g: Graphics; calls: Call[] } {
  const calls: Call[] = [];
  const g = {
    clear() {
      calls.push({ op: 'clear' });
      return g;
    },
    poly(points: number[]) {
      calls.push({ op: 'poly', arg: points });
      return g;
    },
    circle(x: number, y: number, r: number) {
      calls.push({ op: 'circle', arg: { x, y, r } });
      return g;
    },
    fill(style: unknown) {
      calls.push({ op: 'fill', arg: style });
      return g;
    },
    stroke(style: unknown) {
      calls.push({ op: 'stroke', arg: style });
      return g;
    },
  };
  return { g: g as unknown as Graphics, calls };
}

describe('action highlights on the island (plan I-A1)', () => {
  it('names a group cell’s whole set and nothing for other cells', () => {
    const b = groupOf('B');
    expect(groupSiblings(config, b[1] ?? -1)).toEqual(b);
    expect(groupSiblings(config, 0)).toEqual([]);
  });

  it('dims every tile but the highlighted ones and outlines those in the mode colour', () => {
    const b = groupOf('B');
    const { g, calls } = recorder();
    drawHighlights(g, shapes, { mode: 'build', cells: b }, geo.unit);
    const veils = calls.filter(
      (c) => c.op === 'fill' && (c.arg as { alpha: number }).alpha === DIM_ALPHA,
    );
    expect(veils).toHaveLength(shapes.length - b.length);
    const honey = calls.filter(
      (c) =>
        c.op === 'stroke' && (c.arg as { color: number }).color === colorNumber(modeToken('build')),
    );
    expect(honey).toHaveLength(b.length);
  });

  it('clears and draws nothing without highlights', () => {
    const { g, calls } = recorder();
    drawHighlights(g, shapes, null, geo.unit);
    drawPlusPips(g, shapes, null, []);
    expect(calls.every((c) => c.op === 'clear')).toBe(true);
  });

  it('fills the next pip of a cell picked for a level, none past level 3 or off a group', () => {
    const b = groupOf('B');
    const [first = -1, second = -1] = b;
    const levels = config.board.map((_, i) => (i === second ? 3 : 1));
    const { g, calls } = recorder();
    drawPlusPips(g, shapes, { mode: 'build', cells: b, plus: [first, second, 0] }, levels);
    expect(calls.filter((c) => c.op === 'circle')).toHaveLength(1);
  });

  it('gives every mode its own outline colour, with debt and mortgage sharing the cash colour', () => {
    expect(new Set(['build', 'redeem', 'mortgage'].map((m) => modeToken(m as 'build')))).toEqual(
      new Set(['honey', 'teal', 'clay']),
    );
    expect(modeToken('debt')).toBe(modeToken('mortgage'));
  });
});
