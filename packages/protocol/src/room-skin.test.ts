import { describe, expect, it } from 'vitest';
import { HostCommand } from './room.ts';
import { ServerMessage } from './server.ts';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEF';

describe('room skin (#117 decision 5, #119 decision 6)', () => {
  it('host command: a catalogue skin id, an optional trial token, nothing else', () => {
    const ok = (v: unknown) => HostCommand.safeParse(v).success;
    expect(ok({ type: 'skin', skin: 'skin.ua' })).toBe(true);
    expect(ok({ type: 'skin', skin: 'skin.island', trial: TOKEN })).toBe(true);
    expect(ok({ type: 'skin', skin: 'ua' })).toBe(false);
    expect(ok({ type: 'skin', skin: 'skin.UA' })).toBe(false);
    expect(ok({ type: 'skin', skin: `skin.${'a'.repeat(33)}` })).toBe(false);
    expect(ok({ type: 'skin', skin: 'skin.ua', trial: 'short' })).toBe(false);
    expect(ok({ type: 'skin', skin: 'skin.ua', trial: `${TOKEN}=` })).toBe(false);
    expect(ok({ type: 'skin', skin: 'skin.ua', extra: 1 })).toBe(false);
  });

  it('server message roomSkin', () => {
    expect(ServerMessage.safeParse({ type: 'roomSkin', skin: 'skin.ua' }).success).toBe(true);
    expect(ServerMessage.safeParse({ type: 'roomSkin', skin: null }).success).toBe(false);
    expect(ServerMessage.safeParse({ type: 'roomSkin', skin: 'skin.ua', x: 1 }).success).toBe(
      false,
    );
  });
});
