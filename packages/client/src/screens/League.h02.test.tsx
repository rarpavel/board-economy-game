// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { initialsOf, League } from './League.tsx';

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

const row = (i: number, nick: string) => ({
  userId: `u${i}`,
  nick,
  place: i + 1,
  me: i === 1,
  points: 14 - i,
  wins: 1,
  matches: 3,
});

describe('initialsOf (H02)', () => {
  it('two words give two letters, one word one, blanks none', () => {
    expect(initialsOf('Оксана Коваль')).toBe('ОК');
    expect(initialsOf('гліб')).toBe('Г');
    expect(initialsOf('  ')).toBe('');
  });
});

describe('«Ліга» look of mockup H02', () => {
  it('title with the countdown beside it, the rule on «Тиждень» only, a hidden initials avatar per row', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('tab=week')
        ? Response.json({
            tab: 'week',
            rows: [row(0, 'Оксана Коваль'), row(1, 'Я')],
            linkToCompete: false,
            resetsAt: new Date(Date.now() + 2 * 86_400_000 + 4.5 * 3_600_000).toISOString(),
          })
        : Response.json({
            tab: 'all',
            rows: [row(0, 'Оксана')],
            linkToCompete: false,
            resetsAt: null,
          }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <League fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const head = host.querySelector('.league-head');
    expect(head?.querySelector('h2')?.textContent).toBe('Ліга тижня');
    expect(head?.querySelector('[data-testid=league-resets]')?.textContent).toBe(
      'До скидання 2 д 4 год',
    );
    expect(host.querySelector('[data-testid=league]')?.getAttribute('aria-labelledby')).toBe(
      'league-h',
    );
    expect(host.querySelector('[data-testid=league-rule]')?.textContent).toBe(
      'За партію з друзями: 1-е місце 3 очки, 2-е 2, решта 1. Останнє місце завжди 1.',
    );
    const av = [...host.querySelectorAll('.league-av')];
    expect(av.map((a) => a.getAttribute('data-initials'))).toEqual(['ОК', 'Я']);
    expect(av.every((a) => a.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(host.querySelector('[data-testid=league-row]')?.textContent).toBe(
      '1Оксана Коваль14 очок',
    );

    act(() => host.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]?.click());
    await flush();
    expect(host.querySelector('[data-testid=league-rule]')).toBeNull();
    expect(host.querySelector('[data-testid=league-resets]')).toBeNull();
  });
});
