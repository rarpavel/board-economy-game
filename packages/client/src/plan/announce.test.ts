import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { createTranslator } from '../i18n/i18n.ts';
import {
  Announcer,
  BID_GAP_MS,
  REGION_GAP_MS,
  announcement,
  timerAnnouncement,
  type SayContext,
} from './announce.ts';

const t = createTranslator('uk');
const ctx = (over: Partial<SayContext> = {}): SayContext => ({
  me: 0,
  t,
  locale: 'uk',
  cellName: (cell) => (cell === 12 ? 'Затишна кав\u2019ярня' : String(cell)),
  dice: null,
  stepSec: 30,
  ...over,
});
const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('announcements (UX v2 §7.2)', () => {
  it('own turn, debt, auction start and an incoming trade are assertive', () => {
    expect(announcement(ev('TURN_STARTED', { seat: 0, turnId: 1 }), ctx())).toEqual({
      level: 'assertive',
      text: 'Твій хід. 30 секунд',
    });
    expect(
      announcement(ev('TURN_STARTED', { seat: 0, turnId: 1 }), ctx({ stepSec: null }))?.text,
    ).toBe('Твій хід');
    expect(announcement(ev('TURN_STARTED', { seat: 1, turnId: 1 }), ctx())).toBeNull();
    expect(
      announcement(
        ev('DEBT_OPENED', { debtor: 0, creditor: 1, amount: 1450, cause: 'rent' }),
        ctx(),
      ),
    ).toMatchObject({ level: 'assertive' });
    expect(
      announcement(ev('DEBT_OPENED', { debtor: 1, creditor: 0, amount: 5, cause: 'rent' }), ctx()),
    ).toBeNull();
    expect(
      announcement(
        ev('AUCTION_OPENED', { cell: 12, reason: 'declined', minBid: 10, maxBid: null }),
        ctx(),
      ),
    ).toEqual({ level: 'assertive', text: 'Аукціон: Затишна кав\u2019ярня' });
    expect(announcement(ev('TRADE_OFFERED', { from: 2, to: 0 }), ctx())).toEqual({
      level: 'assertive',
      text: 'Пропозиція обміну: 3',
    });
    expect(announcement(ev('TRADE_OFFERED', { from: 2, to: 1 }), ctx())).toBeNull();
  });

  it('a move with its roll, rent and bids are polite; the nick is not declined', () => {
    expect(
      announcement(ev('MOVED', { seat: 1, from: 5, to: 12, steps: 7 }), ctx({ dice: [4, 3] })),
    ).toEqual({ level: 'polite', text: '2: 4 і 3, клітинка: Затишна кав\u2019ярня' });
    expect(announcement(ev('MOVED', { seat: 1, from: 5, to: 12, steps: 7 }), ctx())).toBeNull();
    expect(
      announcement(ev('MONEY', { from: 0, to: 1, amount: 64, cause: 'rent' }), ctx())?.text,
    ).toBe('Рента → 2: 64');
    expect(
      announcement(ev('MONEY', { from: 0, to: null, amount: 64, cause: 'tax' }), ctx()),
    ).toBeNull();
    expect(announcement(ev('BID_PLACED', { seat: 3, cell: 12, amount: 140 }), ctx())).toEqual({
      level: 'polite',
      bid: true,
      text: 'Ставка 140, 4',
    });
  });

  it('the own timer is spoken at 10 and 5 seconds only', () => {
    expect(timerAnnouncement(t, 10_400, 9_900)?.text).toBe('Залишилось 10 секунд');
    expect(timerAnnouncement(t, 5_100, 4_950)?.text).toBe('Залишилось 5 секунд');
    expect(timerAnnouncement(t, 9_000, 8_000)).toBeNull();
    expect(timerAnnouncement(t, 1_000, 0)).toBeNull();
  });
});

describe('Announcer pacing (issue 106 decision 4)', () => {
  const setup = () => {
    let now = 0;
    const timers: { at: number; fn: () => void }[] = [];
    const spoken: string[] = [];
    const a = new Announcer({
      now: () => now,
      schedule: (fn, ms) => timers.push({ at: now + ms, fn }),
      speak: (level, text) => spoken.push(`${level}:${text}`),
    });
    const advance = (ms: number): void => {
      now += ms;
      for (const x of timers.splice(0).sort((p, q) => p.at - q.at)) {
        if (x.at <= now) x.fn();
        else timers.push(x);
      }
    };
    return { a, spoken, advance };
  };

  it('one message per 500 ms per region; a polite backlog keeps the newest', () => {
    const { a, spoken, advance } = setup();
    a.push({ level: 'polite', text: 'a' });
    a.push({ level: 'polite', text: 'b' });
    a.push({ level: 'polite', text: 'c' });
    a.push({ level: 'polite', text: 'd' });
    a.push({ level: 'assertive', text: 'X' });
    expect(spoken).toEqual(['polite:a', 'assertive:X']);
    advance(REGION_GAP_MS);
    expect(spoken).toEqual(['polite:a', 'assertive:X', 'polite:d']);
  });

  it('bids at most once per 2 s; the same text again is spoken again', () => {
    const { a, spoken, advance } = setup();
    a.push({ level: 'polite', text: 'bid 1', bid: true });
    advance(REGION_GAP_MS);
    a.push({ level: 'polite', text: 'bid 2', bid: true });
    advance(BID_GAP_MS);
    a.push({ level: 'polite', text: 'bid 3', bid: true });
    a.push({ level: 'assertive', text: 'same' });
    advance(REGION_GAP_MS);
    a.push({ level: 'assertive', text: 'same' });
    expect(spoken).toEqual(['polite:bid 1', 'polite:bid 3', 'assertive:same', 'assertive:same']);
  });
});
