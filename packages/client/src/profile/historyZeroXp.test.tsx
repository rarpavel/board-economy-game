// @vitest-environment jsdom
/** Retention audit r3 (spec §25 З423): a «+0 XP» row in «Останні партії» says that a bot played most turns. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseHistory } from '../net/history.ts';
import { History } from './History.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

it('names the reason of a zero, and keeps a plain zero without one', () => {
  const list = parseHistory({
    matches: [
      {
        matchId: 'a',
        place: 2,
        xp: 0,
        people: 2,
        finishedAt: '2026-12-20T18:00:00.000Z',
        zero: 'byBot',
      },
      { matchId: 'b', place: 3, xp: 0, people: 1, finishedAt: '2026-12-19T18:00:00.000Z' },
      {
        matchId: 'c',
        place: 1,
        xp: 90,
        people: 1,
        finishedAt: '2026-12-18T18:00:00.000Z',
        zero: 'x',
      },
    ],
  });
  expect(list?.map((m) => m.zero)).toEqual(['byBot', undefined, undefined]);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <History list={list ?? []} />
      </I18nProvider>,
    ),
  );
  const rows = [...host.querySelectorAll('[data-testid="history-row"]')].map((r) => r.textContent);
  expect(rows[0]).toContain('+0 XP: здебільшого грав бот');
  expect(rows[1]).toContain('+0 XP');
  expect(rows[1]).not.toContain('грав бот');
  expect(rows[2]).toContain('+90 XP');
});
