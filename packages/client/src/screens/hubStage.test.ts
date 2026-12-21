import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_SKIN } from '../skin/roomSkin.ts';
import { hubStill } from './HubStage.tsx';

describe('hubStill (re-audit H9)', () => {
  it('shows the still of the field picked for the rooms', () => {
    expect(hubStill('skin.island').src).toMatch(/still-island/);
    expect(hubStill(DEFAULT_ROOM_SKIN).src).toMatch(/still-ua/);
  });

  it('falls back to the default field for a field without a still', () => {
    expect(hubStill('skin.test')).toEqual(hubStill(DEFAULT_ROOM_SKIN));
  });

  it('paints the page in the still edge water, a design token', () => {
    for (const s of ['skin.island', DEFAULT_ROOM_SKIN])
      expect(hubStill(s).water).toMatch(/^var\(--hub-water-[a-z]+\)$/);
  });
});
