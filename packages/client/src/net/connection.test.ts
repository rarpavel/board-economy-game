import { describe, expect, it } from 'vitest';
import {
  KICKED_CLOSE_CODE,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
} from '@rollisle/protocol';
import {
  codeFromUrl,
  joinFailure,
  leaveReason,
  loadSeat,
  normaliseCode,
  saveSeat,
  serverEndpoint,
} from './connection.ts';

class MemoryStorage implements Storage {
  private readonly m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

const loc = (protocol: string, hostname: string): Location => ({ protocol, hostname }) as Location;

describe('room codes (D86)', () => {
  it('normalises case and spaces, refuses look-alikes and wrong lengths', () => {
    expect(normaliseCode(' abc def ')).toBe('ABCDEF');
    expect(normaliseCode('ABCDE')).toBeNull();
    expect(normaliseCode('ABCDE0')).toBeNull();
    expect(normaliseCode('ABCDEO')).toBeNull();
  });

  it('reads ?room= from an invite link', () => {
    expect(codeFromUrl('?room=abcdef')).toBe('ABCDEF');
    expect(codeFromUrl('?room=nope')).toBeNull();
    expect(codeFromUrl('')).toBeNull();
  });
});

describe('server endpoint', () => {
  it('uses VITE_SERVER_URL, else port 2567 on the page host', () => {
    expect(serverEndpoint('wss://game.example', loc('https:', 'x'))).toBe('wss://game.example');
    expect(serverEndpoint(undefined, loc('https:', 'rollisle.app'))).toBe(
      'https://rollisle.app:2567',
    );
    expect(serverEndpoint('', loc('http:', '192.168.1.5'))).toBe('http://192.168.1.5:2567');
  });
});

describe('join failures and close codes', () => {
  it('maps the room refusals to notices', () => {
    expect(joinFailure({ code: 426, message: 'protocol version' })).toBe('versionMismatch');
    expect(joinFailure({ code: 403, message: 'room is full' })).toBe('roomFull');
    expect(joinFailure({ code: 403, message: 'unknown seat token' })).toBe('roomGone');
    expect(joinFailure({ code: 404, message: 'no room with this code' })).toBe('codeInvalid');
    expect(joinFailure({ code: 521, message: 'no rooms found' })).toBe('codeInvalid');
    expect(joinFailure({ code: 522, message: 'room not found' })).toBe('roomGone');
    expect(joinFailure(new TypeError('fetch failed'))).toBe('network');
  });

  it('maps application close codes', () => {
    expect(leaveReason(KICKED_CLOSE_CODE)).toBe('kicked');
    expect(leaveReason(ROOM_EXPIRED_CLOSE_CODE)).toBe('expired');
    expect(leaveReason(REPLACED_CLOSE_CODE)).toBe('replaced');
    expect(leaveReason(1006)).toBe('network');
  });
});

describe('stored seat', () => {
  it('round-trips and survives corrupt values', () => {
    const s = new MemoryStorage();
    expect(loadSeat(s)).toBeNull();
    saveSeat(s, { matchId: 'm', seatToken: 't' });
    expect(loadSeat(s)).toEqual({ matchId: 'm', seatToken: 't' });
    saveSeat(s, null);
    expect(loadSeat(s)).toBeNull();
    s.setItem('rollisle.seat', '{not json');
    expect(loadSeat(s)).toBeNull();
  });
});
