/** Spec §25 З930: the additive messages of watching a friend's match. */
import { describe, expect, it } from 'vitest';
import {
  HostCommand,
  KICKED_CLOSE_CODE,
  MAX_SPECTATORS,
  PAYING_RELEASED_CLOSE_CODE,
  ServerMessage,
  WATCH_ENDED_CLOSE_CODE,
} from './index.ts';

const ok = (m: unknown): boolean => ServerMessage.safeParse(m).success;

describe('watching a friend’s match', () => {
  it('`watching` tells how many watch, never who', () => {
    const msg = { type: 'watching', allowed: true, count: MAX_SPECTATORS, mine: false };
    expect(ok(msg)).toBe(true);
    for (const bad of [
      { ...msg, count: MAX_SPECTATORS + 1 },
      { ...msg, count: -1 },
      { ...msg, nicks: ['Оля'] },
      { type: 'watching', allowed: true, count: 0 },
    ])
      expect(ok(bad)).toBe(false);
  });

  it('`watchSeats` has a seat, its colour and maybe a nick; no id fits in', () => {
    const seat = { seat: 1, slot: 0, nick: null };
    expect(ok({ type: 'watchSeats', seats: [seat, { ...seat, seat: 0, nick: 'Оля' }] })).toBe(true);
    for (const bad of [
      { ...seat, userId: 'u' },
      { ...seat, tag: 7 },
      { ...seat, nick: '' },
    ])
      expect(ok({ type: 'watchSeats', seats: [bad] })).toBe(false);
  });

  it('the host command says on or off, nothing else', () => {
    expect(HostCommand.safeParse({ type: 'watch', allowed: true }).success).toBe(true);
    expect(HostCommand.safeParse({ type: 'watch' }).success).toBe(false);
    expect(HostCommand.safeParse({ type: 'watch', allowed: true, who: 'u' }).success).toBe(false);
  });

  it('the close code is the room’s own', () => {
    expect(WATCH_ENDED_CLOSE_CODE).toBeGreaterThan(PAYING_RELEASED_CLOSE_CODE);
    expect(WATCH_ENDED_CLOSE_CODE).not.toBe(KICKED_CLOSE_CODE);
  });
});
