import { describe, expect, it } from 'vitest';
import { HostCommand, RoomSettingsInput } from './room.ts';
import { ServerMessage } from './server.ts';

const ok = {
  limitMin: 40,
  stepSec: 30,
  reserveSec: 60,
  calmPace: false,
  learningPace: false,
  noTimers: false,
};

describe('room settings (spec §12, D122, #68)', () => {
  it.each([
    ['limitMin', 15, 90],
    ['stepSec', 15, 90],
    ['reserveSec', 0, 180],
  ] as const)('%s: %i–%i, integers only', (key, lo, hi) => {
    const parse = (v: unknown) => RoomSettingsInput.safeParse({ ...ok, [key]: v }).success;
    expect(parse(lo)).toBe(true);
    expect(parse(hi)).toBe(true);
    expect(parse(lo - 1)).toBe(false);
    expect(parse(hi + 1)).toBe(false);
    expect(parse(lo + 0.5)).toBe(false);
    expect(parse(String(lo))).toBe(false);
  });

  it('host command takes any subset, nothing unknown', () => {
    const cmd = (settings: unknown) =>
      HostCommand.safeParse({ type: 'settings', settings }).success;
    expect(cmd({})).toBe(true);
    expect(cmd({ calmPace: true })).toBe(true);
    expect(cmd({ stepSec: 91 })).toBe(false);
    expect(cmd({ seats: 3 })).toBe(false);
    expect(cmd({ noTimers: 'yes' })).toBe(false);
  });

  it('lobby carries effective settings, learning flag and newcomer badges', () => {
    const lobby = {
      type: 'lobby',
      code: 'ABCDEF',
      seats: 4,
      host: 0,
      you: 1,
      members: [
        { slot: 0, connected: true, newcomer: false },
        { slot: 1, connected: true, newcomer: true },
      ],
      settings: { ...ok, learningPace: true, limitMin: 20, stepSec: 60, reserveSec: 120 },
      learningAuto: true,
    };
    expect(ServerMessage.safeParse(lobby).success).toBe(true);
    expect(ServerMessage.safeParse({ ...lobby, settings: { ...ok, limitMin: 10 } }).success).toBe(
      false,
    );
  });
});
