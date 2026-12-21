// @vitest-environment jsdom
/** Round-2 audit (u1 M9): journal lines carry the seat's flag, own lines are bold, rounds are dividers. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Announcer, announcementSeat } from '../plan/announce.ts';
import { journalSeat } from './journal.ts';
import { JournalList } from './JournalList.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('journal list', () => {
  it('names the seat of each line', () => {
    expect(journalSeat(ev('PROPERTY_BOUGHT', { seat: 2, cell: 3, price: 60 }))).toBe(2);
    expect(journalSeat(ev('ROUND_STARTED', { round: 3 }))).toBeNull();
    expect(journalSeat(ev('TRADE_ACCEPTED', { from: 0, to: 1 }))).toBeNull();
    expect(announcementSeat(ev('MOVED', { seat: 1, to: 4 }))).toBe(1);
    expect(announcementSeat(ev('MONEY', { cause: 'rent', to: 3, amount: 10 }))).toBe(3);
    expect(announcementSeat(ev('TRADE_OFFERED', { from: 2, to: 0 }))).toBe(2);
    expect(announcementSeat(ev('AUCTION_OPENED', { cell: 4 }))).toBeUndefined();
  });

  it('the announcer hands the seat on with the line', () => {
    const spoken: [string, number | undefined][] = [];
    const a = new Announcer({
      now: () => 0,
      schedule: () => undefined,
      speak: (_level, text, seat) => spoken.push([text, seat]),
    });
    a.push({ level: 'polite', text: 'Риф: 2 і 1' }, 1);
    expect(spoken).toEqual([['Риф: 2 і 1', 1]]);
  });

  it('a flag before a seat line, own lines and rounds marked', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <JournalList
            you={0}
            journal={[
              { id: 3, text: 'Бот 2: Затримка', seat: 1 },
              { id: 2, text: 'Риф: К3, рівень 2', seat: 0 },
              { id: 1, text: 'Раунд 2', round: true },
            ]}
          />
        </I18nProvider>,
      ),
    );
    const items = [...host.querySelectorAll('li')];
    expect(items.map((li) => li.textContent)).toEqual([
      'Бот 2: Затримка',
      'Риф: К3, рівень 2',
      'Раунд 2',
    ]);
    expect(items.map((li) => li.dataset['kind'])).toEqual([undefined, 'mine', 'round']);
    expect(items[0]?.querySelector('.journal-flag svg')).not.toBeNull();
    expect(items[2]?.querySelector('.journal-flag')).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
