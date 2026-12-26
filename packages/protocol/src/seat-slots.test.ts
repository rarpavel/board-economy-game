/** Scenario audit r2 group 5 H-1 (spec §25 З109): `seatSlots` names each human seat's waiting-room slot. */
import { expect, it } from 'vitest';
import { ServerMessage } from './server.ts';

it('accepts seat and slot pairs', () => {
  const msg = {
    type: 'seatSlots',
    seats: [
      { seat: 0, slot: 2 },
      { seat: 1, slot: 0 },
    ],
  };
  expect(ServerMessage.parse(msg)).toEqual(msg);
});

it('refuses a slot outside the room, extra keys and more seats than a room has', () => {
  const bad = [
    { type: 'seatSlots', seats: [{ seat: 0, slot: 5 }] },
    { type: 'seatSlots', seats: [{ seat: 0, slot: 1, userId: 'u' }] },
    { type: 'seatSlots', seats: Array.from({ length: 6 }, () => ({ seat: 0, slot: 0 })) },
  ];
  for (const m of bad) expect(ServerMessage.safeParse(m).success).toBe(false);
});
