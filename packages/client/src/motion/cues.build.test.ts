/**
 * Re-audit r4 i2 M1, u4 M2: the own new level is the game's reward. The camera comes to the cell while its building
 * grows; another seat's build leaves the camera alone (spec §13 «Камера»: others' turns never zoom).
 */
import { describe, expect, it } from 'vitest';
import { ProjectedEvent } from '@rollisle/protocol';
import { cameraCue } from './cues.ts';
import { ZOOM } from './timing.ts';

const built = (seat: number) =>
  ProjectedEvent.parse({ type: 'UPGRADE_BUILT', payload: { seat, cell: 6, level: 1 } });

describe('the camera on an own build', () => {
  it('comes to the own cell that got a level', () => {
    expect(cameraCue(built(1), 1)).toEqual({ kind: 'cell', cell: 6, zoom: ZOOM });
  });
  it("does not move for another seat's build or a spectator", () => {
    expect(cameraCue(built(2), 1)).toBeNull();
    expect(cameraCue(built(2), null)).toBeNull();
  });
});
