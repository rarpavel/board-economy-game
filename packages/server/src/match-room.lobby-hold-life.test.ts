/** Scenario audit r3 g1 H-1, З210: a dropped member's waiting-room seat lasts as long as the room (D86: 30 min). */
import { describe, expect, it } from 'vitest';
import { LOBBY_RECONNECT_WINDOW_SEC, WAITING_ROOM_TTL_MS } from './match-room.ts';

describe('waiting-room hold', () => {
  it('equals the life of the waiting room, so an empty room keeps its code until it closes', () => {
    expect(LOBBY_RECONNECT_WINDOW_SEC * 1000).toBe(WAITING_ROOM_TTL_MS);
    expect(WAITING_ROOM_TTL_MS).toBe(30 * 60_000);
  });
});
