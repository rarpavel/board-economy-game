/** #237 (spec 129 decision 7): the additive `paying` message and its close code. */
import { describe, expect, it } from 'vitest';
import {
  KICKED_CLOSE_CODE,
  MOVED_CLOSE_CODE,
  PAYING_RELEASED_CLOSE_CODE,
  PROTOCOL_VERSION,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  SERVER_MOVING_CLOSE_CODE,
  ServerMessage,
} from './index.ts';

describe('paying message', () => {
  it('lists lobby slots and the held start; protocol stays 8 (additive)', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    for (const ok of [
      { type: 'paying', slots: [], startInMs: null },
      { type: 'paying', slots: [1, 3], startInMs: 120_000 },
    ])
      expect(ServerMessage.safeParse(ok).success, JSON.stringify(ok)).toBe(true);
    for (const bad of [
      { type: 'paying', slots: [-1], startInMs: null },
      { type: 'paying', slots: [1], startInMs: 1.5 },
      { type: 'paying', slots: [1] },
      { type: 'paying', slots: [1], startInMs: null, userId: 'u' },
      { type: 'paying', slots: [0, 1, 2, 3, 4, 5, 6], startInMs: null },
    ])
      expect(ServerMessage.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('its close code differs from the other room codes', () => {
    const codes = [
      KICKED_CLOSE_CODE,
      ROOM_EXPIRED_CLOSE_CODE,
      REPLACED_CLOSE_CODE,
      SERVER_MOVING_CLOSE_CODE,
      MOVED_CLOSE_CODE,
      PAYING_RELEASED_CLOSE_CODE,
    ];
    expect(new Set(codes).size).toBe(codes.length);
    expect(PAYING_RELEASED_CLOSE_CODE).toBeGreaterThan(4010);
  });
});
