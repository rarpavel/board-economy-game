/** Round-2 audit, island-1 H2: neighbouring cells of one group with one number share one chip. */
import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import { chipRuns, labelAnchor, runAnchor, type LabelCell } from './labels.ts';

const cell = (color: number | null, text: string | null, rent = false): LabelCell => ({
  name: 'x',
  kind: 'property',
  color,
  chip: text === null ? null : { text, rent },
});

describe('chip runs (island-1 H2)', () => {
  it('joins neighbours of one colour with the same number, and only those', () => {
    const runs = chipRuns([
      cell(1, '40'),
      cell(1, '40'),
      cell(1, '40'),
      cell(2, '40'),
      cell(2, '30', true),
      cell(2, '30'),
      cell(null, null),
      cell(3, '60'),
      cell(3, null),
      cell(3, '60'),
    ]);
    expect(runs.get(0)).toEqual([0, 1, 2]);
    expect(runs.get(2)).toEqual([0, 1, 2]);
    expect(runs.get(3)).toEqual([3]);
    expect(runs.get(4)).toEqual([4]);
    expect(runs.get(5)).toEqual([5]);
    expect(runs.has(6)).toBe(false);
    expect(runs.get(7)).toEqual([7]);
    expect(runs.get(9)).toEqual([9]);
  });

  it('never joins corners (no colour)', () => {
    const runs = chipRuns([cell(null, '1'), cell(null, '1')]);
    expect(runs.get(1)).toEqual([1]);
  });

  it('hangs a run’s chip half way between its first and last edges', () => {
    const geo = islandGeometry(600, 500, 12);
    const a = labelAnchor(geo, 1);
    const b = labelAnchor(geo, 3);
    const r = runAnchor(geo, [1, 2, 3]);
    expect(r).not.toBeNull();
    if (a === null || b === null || r === null) return;
    expect(r.edge.x).toBeCloseTo((a.edge.x + b.edge.x) / 2);
    expect(r.edge.y).toBeCloseTo((a.edge.y + b.edge.y) / 2);
    expect(runAnchor(geo, [5])).toEqual(labelAnchor(geo, 5));
  });
});
