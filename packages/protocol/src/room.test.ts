import { describe, expect, it } from 'vitest';
import {
  CreateMatchOptions,
  HostCommand,
  JoinByCodeOptions,
  KICKED_CLOSE_CODE,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  ROOM_CODE_ALPHABET,
  ServerMessage,
  SpectateOptions,
} from './index.ts';

describe('room code (D86)', () => {
  it('has no look-alike pair', () => {
    for (const [x, y] of ['0O', '1I', '1L', 'IL', '2Z', '5S', '8B', 'UV']) {
      expect(ROOM_CODE_ALPHABET.includes(x ?? '') && ROOM_CODE_ALPHABET.includes(y ?? '')).toBe(
        false,
      );
    }
    for (const c of '01IL') expect(ROOM_CODE_ALPHABET).not.toContain(c);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(ROOM_CODE_ALPHABET.length);
  });

  it('join by code takes exactly 6 upper-case alphabet characters', () => {
    const ok = (code: string): boolean =>
      JoinByCodeOptions.safeParse({ protocolVersion: 1, code }).success;
    expect(ok('ABC347')).toBe(true);
    expect(ok('abc347')).toBe(false);
    expect(ok('ABC34')).toBe(false);
    expect(ok('ABC3470')).toBe(false);
    expect(ok('ABCO47')).toBe(false);
  });
});

describe('room options and host commands', () => {
  it('create takes 2–5 seats', () => {
    const ok = (seats: number): boolean =>
      CreateMatchOptions.safeParse({ protocolVersion: 1, seats }).success;
    expect([1, 2, 5, 6, 2.5].map(ok)).toEqual([false, true, true, false, false]);
  });

  it('host commands are strict', () => {
    expect(HostCommand.safeParse({ type: 'start' }).success).toBe(true);
    expect(HostCommand.safeParse({ type: 'kick', slot: 4 }).success).toBe(true);
    expect(HostCommand.safeParse({ type: 'kick', slot: 5 }).success).toBe(false);
    expect(HostCommand.safeParse({ type: 'start', now: true }).success).toBe(false);
  });
});

describe('lobby messages', () => {
  it('joined and lobby parse', () => {
    expect(
      ServerMessage.safeParse({ type: 'joined', matchId: 'm1', slot: 0, seatToken: 'abc' }).success,
    ).toBe(true);
    const lobby = {
      type: 'lobby',
      code: 'ABC347',
      seats: 4,
      host: 0,
      you: 1,
      members: [
        { slot: 0, connected: true },
        { slot: 1, connected: false },
      ],
    };
    expect(ServerMessage.safeParse(lobby).success).toBe(true);
    expect(ServerMessage.safeParse({ ...lobby, seats: 6 }).success).toBe(false);
  });

  it('a host command from a non-host is rejected with NOT_HOST', () => {
    expect(
      ServerMessage.safeParse({ type: 'rejected', clientActionId: null, code: 'NOT_HOST' }).success,
    ).toBe(true);
  });
});

describe('room settings and timers (D122, D85)', () => {
  it('create takes the host settings within D122 bounds', () => {
    const ok = (o: Record<string, unknown>): boolean =>
      CreateMatchOptions.safeParse({ protocolVersion: 1, seats: 4, ...o }).success;
    expect(ok({ limitMin: 15, stepSec: 90, calmPace: true })).toBe(true);
    expect(ok({ limitMin: 14 })).toBe(false);
    expect(ok({ limitMin: 91 })).toBe(false);
    expect(ok({ stepSec: 14 })).toBe(false);
    expect(ok({ stepSec: 30.5 })).toBe(false);
  });

  it('timers carry relative integer deadlines', () => {
    const msg = {
      type: 'timers',
      seq: 7,
      clockMs: 61_000,
      limitMs: 2_400_000,
      deadlines: [{ scope: 'turnStep', seat: 1, msLeft: 29_500 }],
    };
    expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(
      ServerMessage.safeParse({ ...msg, deadlines: [{ scope: 'trade', seat: 1, msLeft: 1 }] })
        .success,
    ).toBe(false);
    expect(
      ServerMessage.safeParse({ ...msg, deadlines: [{ scope: 'debt', seat: 1, msLeft: 0.5 }] })
        .success,
    ).toBe(false);
  });
});

describe('spectate options (#45)', () => {
  it('needs spectate: true and a matchId; no seat token', () => {
    const ok = { protocolVersion: 1, matchId: 'a-b-c', spectate: true };
    expect(SpectateOptions.safeParse(ok).success).toBe(true);
    expect(SpectateOptions.safeParse({ ...ok, spectate: false }).success).toBe(false);
    expect(SpectateOptions.safeParse({ ...ok, matchId: '' }).success).toBe(false);
    expect(SpectateOptions.safeParse({ ...ok, seatToken: 'x' }).success).toBe(false);
  });
});

describe('close codes', () => {
  it('are application codes outside the range Colyseus reserves (4000–4010), all different', () => {
    const codes = [KICKED_CLOSE_CODE, ROOM_EXPIRED_CLOSE_CODE, REPLACED_CLOSE_CODE];
    for (const c of codes) {
      expect(c).toBeGreaterThan(4010);
      expect(c).toBeLessThan(5000);
    }
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('notice message (#174)', () => {
  it('timeout with a toast scope, or emergency with sec', () => {
    const t = { type: 'notice', seq: 9, notice: { kind: 'timeout', scope: 'roll', seat: 2 } };
    expect(ServerMessage.safeParse(t).success).toBe(true);
    expect(
      ServerMessage.safeParse({ ...t, notice: { kind: 'timeout', scope: 'auction', seat: null } })
        .success,
    ).toBe(true);
    expect(
      ServerMessage.safeParse({ ...t, notice: { kind: 'timeout', scope: 'turnStep', seat: 2 } })
        .success,
    ).toBe(false);
    expect(ServerMessage.safeParse({ ...t, notice: { kind: 'emergency', sec: 12 } }).success).toBe(
      true,
    );
    expect(
      ServerMessage.safeParse({ ...t, notice: { kind: 'emergency', sec: 12.5 } }).success,
    ).toBe(false);
  });
});
