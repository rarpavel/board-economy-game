import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { liveBubbles, loadMuted, reactionText, saveMuted } from './reactions.ts';

const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
type Reaction = Extract<ServerMessage, { type: 'reaction' }>;
const r = (seat: Reaction['seat'], id: Reaction['id'], receivedAt: number) => ({
  reaction: { type: 'reaction' as const, seat, id, at: 0 },
  receivedAt,
});

describe('reactions (issue 101)', () => {
  it('phrases and emoji names in the receiver locale', () => {
    expect(reactionText('qp.gg', (k) => `<${k}>`)).toBe('<qp.gg>');
    expect(reactionText('em.party', (k) => `<${k}>`)).toBe('<em.party>');
  });

  it('the newest bubble per seat for 2.5 s, muted seats left out', () => {
    const got = [r(0, 'qp.gg', 0), r(0, 'em.party', 1000), r(1, 'qp.gg', 500), r(2, 'qp.gg', 900)];
    const live = liveBubbles(got, new Set([2]), 2900);
    expect([...live]).toEqual([
      [0, 'em.party'],
      [1, 'qp.gg'],
    ]);
    expect(liveBubbles(got, new Set(), 3500).size).toBe(0);
  });

  it('the mute list is kept per match', () => {
    const s = storage();
    saveMuted(s, 'm1', new Set([3, 1]));
    expect([...loadMuted(s, 'm1')]).toEqual([1, 3]);
    expect(loadMuted(s, 'm2').size).toBe(0);
    s.setItem('rl.mute.m3', 'not json');
    expect(loadMuted(s, 'm3').size).toBe(0);
  });
});
