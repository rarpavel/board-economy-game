/** #97 decision 5: the additive `lobbyBotLevel` message with the room's bot level. */
import { describe, expect, it } from 'vitest';
import { ServerMessage } from './index.ts';

describe('lobbyBotLevel', () => {
  it('one of the three levels, nothing else', () => {
    for (const level of ['easy', 'intermediate', 'medium'])
      expect(ServerMessage.safeParse({ type: 'lobbyBotLevel', level }).success).toBe(true);
    for (const bad of [
      { type: 'lobbyBotLevel', level: 'hard' },
      { type: 'lobbyBotLevel' },
      { type: 'lobbyBotLevel', level: 'easy', slot: 1 },
    ])
      expect(ServerMessage.safeParse(bad).success).toBe(false);
  });
});
