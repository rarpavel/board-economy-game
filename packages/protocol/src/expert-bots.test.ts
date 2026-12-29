/** Spec §25 З900, З901: the additive messages of the expert level. */
import { describe, expect, it } from 'vitest';
import { ServerMessage } from './index.ts';

const ok = (m: unknown): boolean => ServerMessage.safeParse(m).success;

describe('expert bots on the wire', () => {
  it('lobbyBotExpert carries nothing', () => {
    expect(ok({ type: 'lobbyBotExpert' })).toBe(true);
    expect(ok({ type: 'lobbyBotExpert', level: 'expert' })).toBe(false);
  });

  it('botStyles names a character per seat', () => {
    expect(
      ok({
        type: 'botStyles',
        seats: [
          { seat: 1, style: 'cautious' },
          { seat: 2, style: 'trader' },
          { seat: 3, style: 'builder' },
        ],
      }),
    ).toBe(true);
    for (const seats of [
      [{ seat: 1, style: 'shark' }],
      [{ seat: 9, style: 'trader' }],
      [{ seat: 1, style: 'trader', level: 'expert' }],
    ])
      expect(ok({ type: 'botStyles', seats })).toBe(false);
  });

  it('lobbyBotLevel keeps its three levels, so protocol 8 stays as it is', () => {
    expect(ok({ type: 'lobbyBotLevel', level: 'expert' })).toBe(false);
  });
});
