/** Round-3 audit u4 M3: the additive `lobbyNicks` message names the waiting-room members by slot. */
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, ServerMessage } from './index.ts';

describe('lobbyNicks message', () => {
  it('carries a nick (or null for a 13–17 player, D191) per lobby slot; protocol stays 8', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    const msg = {
      type: 'lobbyNicks',
      members: [
        { slot: 0, nick: 'Meeple' },
        { slot: 2, nick: null },
      ],
    };
    expect(ServerMessage.parse(msg)).toEqual(msg);
    expect(ServerMessage.parse({ type: 'lobbyNicks', members: [] })).toEqual({
      type: 'lobbyNicks',
      members: [],
    });
  });

  it('rejects an empty or overlong nick, a user id and more members than seats', () => {
    for (const bad of [
      { type: 'lobbyNicks', members: [{ slot: 0, nick: '' }] },
      { type: 'lobbyNicks', members: [{ slot: 0, nick: 'x'.repeat(65) }] },
      { type: 'lobbyNicks', members: [{ slot: 0, nick: 'A', userId: 'u1' }] },
      {
        type: 'lobbyNicks',
        members: Array.from({ length: 6 }, (_, slot) => ({ slot, nick: 'A' })),
      },
    ])
      expect(ServerMessage.safeParse(bad).success).toBe(false);
  });
});
