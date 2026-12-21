import { createRulesetConfig } from '@rollisle/engine';
import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { drawFlashes } from './highlights.ts';
import { islandGeometry } from './island.ts';
import type { Config } from './model.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);

interface Call {
  readonly op: 'poly' | 'fill' | 'stroke' | 'clear';
  readonly arg?: unknown;
}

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

describe('event marks on the island (plan I-A2)', () => {
  it('fills and outlines each marked tile in its colour over an ink edge', () => {
    const { g, calls } = recorder();
    const honey = colorNumber('honey');
    const p2 = colorNumber('player-2');
    drawFlashes(
      g,
      shapes,
      [
        { cell: 5, color: p2 },
        { cell: 9, color: honey },
      ],
      geo.unit,
    );
    expect(calls[0]?.op).toBe('clear');
    const fills = calls.filter((c) => c.op === 'fill').map((c) => c.arg as { color: number });
    expect(fills.map((f) => f.color)).toEqual([p2, honey]);
    const strokes = calls.filter((c) => c.op === 'stroke').map((c) => c.arg as { color: number });
    expect(strokes.map((s) => s.color)).toEqual([
      colorNumber('ink'),
      p2,
      colorNumber('ink'),
      honey,
    ]);
    expect(calls.find((c) => c.op === 'poly')?.arg).toEqual(
      shapes[5]?.top.flatMap((p) => [p.x, p.y]),
    );
  });

  it('draws nothing but the clear with no marks, and skips a cell off the board', () => {
    const { g, calls } = recorder();
    drawFlashes(g, shapes, [{ cell: 999, color: 0 }], geo.unit);
    expect(calls).toEqual([{ op: 'clear' }]);
  });
});
