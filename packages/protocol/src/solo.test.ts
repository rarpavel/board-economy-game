import { describe, expect, it } from 'vitest';
import { SeatCommand } from './client.ts';
import { ServerMessage } from './server.ts';
import { PROTOCOL_VERSION } from './version.ts';

describe('solo pause and «Продовжити?» (#68)', () => {
  it('seat commands: presence with a tab state, continue', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    expect(SeatCommand.parse({ type: 'presence', state: 'background' })).toEqual({
      type: 'presence',
      state: 'background',
    });
    expect(SeatCommand.safeParse({ type: 'presence', state: 'foreground' }).success).toBe(true);
    expect(SeatCommand.safeParse({ type: 'presence', state: 'hidden' }).success).toBe(false);
    expect(SeatCommand.safeParse({ type: 'presence' }).success).toBe(false);
    expect(SeatCommand.parse({ type: 'continue' })).toEqual({ type: 'continue' });
    expect(SeatCommand.safeParse({ type: 'continue', at: 1 }).success).toBe(false);
  });

  it('notices: stillThere and soloPause carry nothing else', () => {
    for (const kind of ['stillThere', 'soloPause'] as const) {
      expect(ServerMessage.safeParse({ type: 'notice', seq: 3, notice: { kind } }).success).toBe(
        true,
      );
      expect(
        ServerMessage.safeParse({ type: 'notice', seq: 3, notice: { kind, seat: 0 } }).success,
      ).toBe(false);
    }
  });
});
