// @vitest-environment jsdom
/** Spec §25 З980: a match on the device, seen through the same reducer as a room's. */
import type { ServerMessage } from '@rollisle/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { challengeOfMatch } from '../challenges/progress.ts';
import type { MatchLink } from '../net/connection.ts';
import { phaseOf, rejoinedSession, type RoomSession } from '../net/session.ts';
import { openDeviceMatch } from './deviceLink.ts';
import {
  DEVICE_MATCH_KEY,
  dropDeviceMatch,
  isDeviceMatch,
  savedDeviceMatch,
} from './deviceMatch.ts';

let inbox: ServerMessage[];
let link: MatchLink | null = null;
const handlers = {
  onMessage: (m: ServerMessage): void => {
    inbox.push(m);
  },
};
/** As App holds it: every message of the match so far. */
const now = (): RoomSession => rejoinedSession(null, link?.matchId ?? '', inbox);
const open = (what: Parameters<typeof openDeviceMatch>[0]): MatchLink => {
  link = openDeviceMatch(what, handlers);
  return link;
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  inbox = [];
});
afterEach(() => {
  void link?.leave();
  vi.useRealTimers();
});

const SOLO = { kind: 'solo', seats: 4, level: 'easy' } as const;

describe('openDeviceMatch', () => {
  it('starts a match the match screen can show, kept on the device', () => {
    const { matchId } = open({ setup: SOLO, skin: 'skin.space' });
    expect(isDeviceMatch(matchId)).toBe(true);
    expect(phaseOf(now())).toBe('match');
    expect(now().state?.seats).toHaveLength(4);
    expect(now().roomSkin).toBe('skin.space');
    expect(savedDeviceMatch()).toEqual({ challenge: null, round: now().state?.round });
  });

  it('answers an action after the call that sent it, and the bots go on by themselves', async () => {
    const l = open({ setup: SOLO, skin: 'skin.ua' });
    const seat = now().welcome?.seat ?? -1;
    const role = now().state?.rolePick?.offers[seat as 0]?.[0];
    if (role === undefined) throw new Error('no role offered');
    const id = l.sendAction(seat, { type: 'PICK_ROLE', role });
    expect(inbox.some((m) => m.type === 'accepted')).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(inbox).toContainEqual(expect.objectContaining({ type: 'accepted', clientActionId: id }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(now().state?.status).toBe('playing');
  });

  it('a challenge knows its goal, also when it goes on after a reload', () => {
    const { matchId } = open({ setup: { kind: 'challenge', id: 'group' }, skin: 'skin.ua' });
    expect(challengeOfMatch(matchId)).toBe('group');
    expect(savedDeviceMatch()).toEqual({ challenge: 'group', round: 1 });
    void link?.leave();
    const before = now().state;
    expect(before).not.toBeNull();
    inbox = [];
    expect(open('saved').matchId).toBe(matchId);
    expect(now().state).toEqual(before);
  });

  it('leaving keeps the match and stops it', async () => {
    const l = open({ setup: SOLO, skin: 'skin.ua' });
    await l.leave();
    const kept = localStorage.getItem(DEVICE_MATCH_KEY);
    const seen = inbox.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(inbox).toHaveLength(seen);
    expect(localStorage.getItem(DEVICE_MATCH_KEY)).toBe(kept);
    dropDeviceMatch();
    expect(savedDeviceMatch()).toBeNull();
  });

  it('a saved match that cannot go on is dropped, not offered again', () => {
    open({ setup: SOLO, skin: 'skin.ua' });
    const saved = JSON.parse(localStorage.getItem(DEVICE_MATCH_KEY) ?? '{}') as object;
    localStorage.setItem(DEVICE_MATCH_KEY, JSON.stringify({ ...saved, engine: '0.0.0' }));
    expect(savedDeviceMatch()).toBeNull();
    expect(() => open('saved')).toThrow();
    expect(localStorage.getItem(DEVICE_MATCH_KEY)).toBeNull();
    localStorage.setItem(DEVICE_MATCH_KEY, '{');
    expect(savedDeviceMatch()).toBeNull();
    expect(() => open('saved')).toThrow();
  });
});
