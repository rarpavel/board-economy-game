/** Round-2 audit, island-1 M3: bigger level pips, still inside their strip on a small phone. */
import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import type { Config } from './model.ts';
import { levelPips, pipEdge } from './spots.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;

describe('level pips fit their strip (island-1 M3)', () => {
  for (const [w, h] of [
    [320, 560],
    [360, 640],
    [600, 500],
  ] as const) {
    it(`at ${w}×${h}`, () => {
      for (const { top, band } of tileShapes(islandGeometry(w, h, 12), config)) {
        if (band === null) continue;
        const edge = pipEdge(top, band);
        const depth = Math.hypot(
          (edge[0].x + edge[1].x - edge[2].x - edge[3].x) / 2,
          (edge[0].y + edge[1].y - edge[2].y - edge[3].y) / 2,
        );
        expect(levelPips(edge).radius * 2).toBeLessThanOrEqual(depth);
      }
    });
  }
});
