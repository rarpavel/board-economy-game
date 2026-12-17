import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { applyMessage, emptySession, phaseOf, seatRows } from './session.ts';

const MATCH = 'm-1';
type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

const lobby = (over: Partial<Lobby> = {}): Lobby => ({
  type: 'lobby',
  code: 'ABCDEF',
  seats: 4,
  host: 0,
  you: 1,
  members: [
    { slot: 1, connected: true },
    { slot: 0, connected: false },
  ],
  ...over,
});

describe('session reducer', () => {
  it('goes connecting → lobby → match', () => {
    let s = emptySession(MATCH);
    expect(phaseOf(s)).toBe('connecting');
    s = applyMessage(s, {
      type: 'joined',
      matchId: MATCH,
      slot: 1,
      seatToken: 'tok',
    });
    expect(s.slot).toBe(1);
    expect(phaseOf(s)).toBe('connecting');
    s = applyMessage(s, lobby());
    expect(phaseOf(s)).toBe('lobby');
    s = applyMessage(s, {
      type: 'welcome',
      protocolVersion: 1,
      matchId: MATCH,
      seat: 2,
      config: {} as never,
    });
    expect(phaseOf(s)).toBe('match');
    expect(s.lobby).toBeNull();
  });

  it('ignores joined and welcome of another match', () => {
    const s = emptySession(MATCH);
    expect(applyMessage(s, { type: 'joined', matchId: 'other', slot: 0, seatToken: 't' })).toBe(s);
    expect(
      applyMessage(s, {
        type: 'welcome',
        protocolVersion: 1,
        matchId: 'other',
        seat: null,
        config: {} as never,
      }),
    ).toBe(s);
  });

  it('keeps the newest timers', () => {
    const t = (seq: number): ServerMessage => ({
      type: 'timers',
      seq,
      clockMs: 0,
      limitMs: 0,
      deadlines: [],
    });
    let s = applyMessage(emptySession(MATCH), t(5));
    s = applyMessage(s, t(3));
    expect(s.timers?.seq).toBe(5);
  });

  it('keeps the last rejection', () => {
    const s = applyMessage(emptySession(MATCH), {
      type: 'rejected',
      clientActionId: null,
      code: 'NOT_HOST',
    });
    expect(s.lastRejection?.code).toBe('NOT_HOST');
  });
});

describe('seatRows', () => {
  it('lists members by slot, then free seats for bots', () => {
    const rows = seatRows(lobby());
    expect(rows.map((r) => r.member?.slot ?? null)).toEqual([0, 1, null, null]);
    expect(rows[0]).toMatchObject({ isHost: true, isYou: false });
    expect(rows[1]).toMatchObject({ isHost: false, isYou: true });
    expect(rows[2]).toMatchObject({ isHost: false, isYou: false });
  });
});
