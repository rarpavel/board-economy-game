import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { botPlaysForMe, newTakeovers, presenceBySeat } from './presence.ts';

type Presence = Extract<ServerMessage, { type: 'presence' }>;
const p = (c1: 'human' | 'substitute', c2: 'human' | 'substitute' = 'human'): Presence => ({
  type: 'presence',
  seq: 1,
  seats: [
    { seat: 0, control: 'bot', connected: true },
    { seat: 1, control: c1, connected: c1 === 'human' },
    { seat: 2, control: c2, connected: true },
  ],
});

describe('presence marks (#67)', () => {
  it('the banner shows only when the substitute plays my seat', () => {
    expect(botPlaysForMe(p('substitute'), 1)).toBe(true);
    expect(botPlaysForMe(p('substitute'), 2)).toBe(false);
    expect(botPlaysForMe(p('substitute'), null)).toBe(false);
    expect(botPlaysForMe(null, 1)).toBe(false);
  });

  it('a toast for each other seat the substitute takes, once; not for mine, a lobby bot or the first message', () => {
    expect(newTakeovers(p('human'), p('substitute'), 2)).toEqual([1]);
    expect(newTakeovers(p('human'), p('substitute'), 1)).toEqual([]);
    expect(newTakeovers(p('substitute'), p('substitute'), 2)).toEqual([]);
    expect(newTakeovers(null, p('substitute'), 2)).toEqual([]);
    expect(newTakeovers(p('human', 'human'), p('substitute', 'substitute'), null)).toEqual([1, 2]);
  });

  it('by seat', () => {
    expect(presenceBySeat(p('substitute')).get(1)).toEqual({
      seat: 1,
      control: 'substitute',
      connected: false,
    });
    expect(presenceBySeat(null).size).toBe(0);
  });
});
