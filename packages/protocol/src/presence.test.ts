import { describe, expect, it } from 'vitest';
import { SEAT_MESSAGE, SeatCommand } from './client.ts';
import { ServerMessage } from './server.ts';

describe('presence and seat commands (#67)', () => {
  it('presence carries control and connected per seat', () => {
    const msg = {
      type: 'presence',
      seq: 12,
      seats: [
        { seat: 0, control: 'human', connected: true },
        { seat: 1, control: 'substitute', connected: false },
        { seat: 2, control: 'bot', connected: true },
      ],
    };
    expect(ServerMessage.parse(msg)).toEqual(msg);
    expect(
      ServerMessage.safeParse({ ...msg, seats: [{ seat: 0, control: 'ghost', connected: true }] })
        .success,
    ).toBe(false);
    expect(
      ServerMessage.safeParse({ ...msg, seats: [{ seat: 0, control: 'human' }] }).success,
    ).toBe(false);
  });

  it('«Я тут» is the only seat command; extra fields are refused', () => {
    expect(SEAT_MESSAGE).toBe('seat');
    expect(SeatCommand.parse({ type: 'imBack' })).toEqual({ type: 'imBack' });
    expect(SeatCommand.safeParse({ type: 'imBack', seat: 1 }).success).toBe(false);
    expect(SeatCommand.safeParse({ type: 'other' }).success).toBe(false);
  });
});
