/**
 * Round 2 u4 M3: clock reminders are spoken in full but not journaled as such: «Залишилось 10 секунд» stays out of the
 * journal and «Твій хід. 32 секунди» is written as «Твій хід»; events (moves, rent, auctions) reach it as spoken.
 */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import {
  Announcer,
  announcement,
  journalSay,
  timerAnnouncement,
  type SayContext,
} from './announce.ts';

const t = createTranslator('uk');
const ctx: SayContext = {
  me: 0,
  t,
  locale: 'uk',
  cellName: (cell) => `cell ${cell}`,
  dice: [3, 4],
  stepSec: 32,
};
const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('clock reminders in the journal (round 2 u4 M3)', () => {
  it('gives the own turn and the time left their journal line, not the events', () => {
    const turn = ev('TURN_STARTED', { seat: 0, turnId: 1 });
    expect(journalSay(turn, announcement(turn, ctx), t)).toMatchObject({
      text: 'Твій хід. 32 секунди',
      journal: 'Твій хід',
    });
    expect(timerAnnouncement(t, 10_400, 9_900)?.journal).toBeNull();
    const move = ev('MOVED', { seat: 1, from: 0, to: 7 });
    expect(journalSay(move, announcement(move, ctx), t)?.journal).toBeUndefined();
    expect(journalSay(turn, null, t)).toBeNull();
  });

  it('hands the journal line to speak', () => {
    const calls: unknown[][] = [];
    const a = new Announcer({
      now: () => 0,
      schedule: () => undefined,
      speak: (...args) => calls.push(args),
    });
    a.push({ level: 'assertive', text: 'Залишилось 10 секунд', journal: null });
    a.push({ level: 'polite', text: 'move' }, 1);
    expect(calls).toEqual([
      ['assertive', 'Залишилось 10 секунд', undefined, null],
      ['polite', 'move', 1],
    ]);
  });
});
