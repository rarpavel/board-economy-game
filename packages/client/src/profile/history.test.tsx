// @vitest-environment jsdom
/** Retention audit r2 M5 (З265): «Останні партії» in the profile. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseHistory } from '../net/history.ts';
import { History } from './History.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const body = {
  matches: [
    { matchId: 'a', place: 1, xp: 180, people: 1, finishedAt: '2026-12-20T18:00:00.000Z' },
    { matchId: 'b', place: 3, xp: 51, people: 3, finishedAt: '2026-12-19T18:00:00.000Z' },
  ],
};

describe('profile history (r2 M5)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('parses the list and rejects a malformed one', () => {
    expect(parseHistory(body)?.map((m) => m.place)).toEqual([1, 3]);
    expect(parseHistory({ appearance: {} })).toBeNull();
    expect(
      parseHistory({ matches: [{ matchId: 'a', place: 0, xp: 1, people: 1, finishedAt: 'x' }] }),
    ).toBeNull();
  });

  it('one row per match: result, XP, date and company', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <History list={parseHistory(body) ?? []} />
        </I18nProvider>,
      ),
    );
    const rows = [...host.querySelectorAll('[data-testid="history-row"]')].map(
      (r) => r.textContent,
    );
    expect(host.querySelector('#history-h')?.textContent).toBe('Останні партії');
    expect(rows[0]).toContain('Перемога · +180 XP');
    expect(rows[0]).toContain('з ботами');
    expect(rows[1]).toContain('+51 XP');
    expect(rows[1]).toContain('людей: 3');
  });

  it('nothing without a finished match', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <History list={[]} />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="history"]')).toBeNull();
  });
});
