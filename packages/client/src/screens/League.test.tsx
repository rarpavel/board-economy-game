// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { League } from './League.tsx';
import { LeagueSummary } from './LeagueSummary.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
};

const rows = (n: number, mine: number) =>
  Array.from({ length: n }, (_, i) => ({
    userId: `u${i}`,
    nick: `Гравець ${i + 1}`,
    place: i + 1,
    me: i === mine,
    points: 20 - i,
    wins: 5 - Math.min(i, 5),
    matches: 6,
  }));

describe('«Ліга» (UX v2 §4.1, issue 115)', () => {
  it('week: points with plurals, the own row pinned past 10 rows; all time: wins and games', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('tab=week')
        ? Response.json({ tab: 'week', rows: rows(12, 11), linkToCompete: false, resetsAt: null })
        : Response.json({ tab: 'all', rows: rows(2, 0), linkToCompete: false, resetsAt: null }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <League fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const shown = (): string[] =>
      [...host.querySelectorAll('[data-testid=league-row]')].map((r) => r.textContent ?? '');
    expect(shown()).toHaveLength(11);
    expect(shown()[0]).toBe('1Гравець 120 очок');
    expect(shown()[10]).toBe('12Гравець 129 очок');
    act(() => host.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]?.click());
    await flush();
    expect(shown()[0]).toBe('1Гравець 15 перемог · 6 партій');
  });

  it('a guest sees only the own row without a place and the call to link', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ tab: 'week', rows: rows(1, 0), linkToCompete: true, resetsAt: null }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <League fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('.place')).toBeNull();
    expect(host.querySelector('[data-testid=league-guest]')?.textContent).toBe(
      "Прив'яжи вхід, щоб змагатися з друзями",
    );
  });
});

describe('«Підсумок тижня» (decision 5, D202)', () => {
  it('shows the place for the top 3 and marks the card seen on «Зрозуміло»', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/summary')
        ? Response.json({ card: { week: '2026-W51', top3: true, place: 2, points: 9, matches: 4 } })
        : Response.json({ seen: true }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <LeagueSummary fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid=league-summary] p')?.textContent).toBe(
      'Ти 2-й серед друзів, 9 очок',
    );
    act(() =>
      host.querySelector<HTMLButtonElement>('[data-testid=league-summary] button')?.click(),
    );
    expect(host.querySelector('[data-testid=league-summary]')).toBeNull();
    expect(String(fetchFn.mock.calls[1]?.[0])).toMatch(/\/api\/league\/summary\/seen$/);
  });
});
