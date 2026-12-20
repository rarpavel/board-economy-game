/** #112 decision 5 (D182): the additive `lobbyAppearance` and `appearance` messages with what each player wears. */
import { describe, expect, it } from 'vitest';
import { Appearance, PROTOCOL_VERSION, ServerMessage } from './index.ts';

const worn = {
  frame: 'frame.first-shore',
  title: 'title.housewarming',
  pawnColor: 'pawnColor.mint',
  diceMaterial: 'diceMaterial.painted-ceramic',
  pawnSet: 'pawnSet.island-crafts',
};

describe('appearance messages (#112)', () => {
  it('carries item ids per lobby slot and per seat; protocol stays 8 (additive)', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    const lobby = {
      type: 'lobbyAppearance',
      members: [
        { slot: 0, appearance: worn },
        { slot: 3, appearance: { title: 'title.good-deal' } },
      ],
    };
    const match = {
      type: 'appearance',
      seats: [
        { seat: 1, appearance: { frame: 'frame.rope' } },
        { seat: 4, appearance: {} },
      ],
    };
    expect(ServerMessage.parse(lobby)).toEqual(lobby);
    expect(ServerMessage.parse(match)).toEqual(match);
    expect(ServerMessage.parse({ type: 'appearance', seats: [] })).toEqual({
      type: 'appearance',
      seats: [],
    });
  });

  it('takes in each slot only an id of its own class', () => {
    expect(Appearance.safeParse(worn).success).toBe(true);
    for (const bad of [
      { frame: 'title.housewarming' },
      { title: 'frame.rope' },
      { pawnColor: 'pawnColor.' },
      { diceMaterial: 'diceMaterial.Oak' },
      { pawnSet: 'pawnSet.a b' },
      { frame: `frame.${'x'.repeat(41)}` },
      { skin: 'skin.ua' },
      { frame: null },
    ])
      expect(Appearance.safeParse(bad).success).toBe(false);
  });

  it('refuses user ids, extra keys and more entries than a room has', () => {
    const entry = { seat: 0, appearance: {} };
    for (const bad of [
      { type: 'appearance', seats: [{ ...entry, userId: 'u-1' }] },
      { type: 'appearance', seats: Array.from({ length: 6 }, () => entry) },
      { type: 'appearance', seats: [{ seat: 0 }] },
      { type: 'lobbyAppearance', members: [{ slot: 5, appearance: {} }] },
      { type: 'lobbyAppearance', members: [{ seat: 0, appearance: {} }] },
      { type: 'lobbyAppearance', members: [], seats: [] },
    ])
      expect(ServerMessage.safeParse(bad).success).toBe(false);
  });
});
