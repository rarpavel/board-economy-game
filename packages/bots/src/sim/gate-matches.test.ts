import { describe, expect, it } from 'vitest';
import {
  EASY_TABLE_CELLS,
  EXPLOIT_CELLS,
  FRIENDS_TABLE_CELLS,
  GATE_CELLS,
  GATE_MATCHES,
  HUMAN_TABLE_CELLS,
} from './gate.ts';

// Spec §25 З197 (#846): I1 sits near the top of its band, so a gate run plays it 4 × 1600 matches.
describe('#98 gate: matches per cell', () => {
  it('plays I1 four times as long, every other cell GATE_MATCHES', () => {
    const cells = [
      ...GATE_CELLS,
      ...HUMAN_TABLE_CELLS,
      ...FRIENDS_TABLE_CELLS,
      ...EXPLOIT_CELLS,
      ...EASY_TABLE_CELLS,
    ];
    expect(cells.filter((c) => c.matches !== undefined).map((c) => [c.id, c.matches])).toEqual([
      ['I1', 4 * GATE_MATCHES],
    ]);
  });
});
