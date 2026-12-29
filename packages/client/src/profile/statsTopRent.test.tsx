// @vitest-environment jsdom
/** З651: the biggest rent in «Твоя статистика». */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseStats } from '../net/stats.ts';
import { Stats } from './Stats.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const body = { matches: 7, wins: 2, role: 'logist', rents: 31 };

function rows(answer: unknown): (string | null)[][] {
  const stats = parseStats(answer);
  if (stats === null) throw new Error('not parsed');
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Stats stats={stats} />
      </I18nProvider>,
    ),
  );
  const out = [...host.querySelectorAll('dl > div')].map((d) =>
    [...d.children].map((c) => c.textContent),
  );
  act(() => root.unmount());
  return out;
}

it('shows the amount before the number of payments', () => {
  expect(rows({ ...body, topRent: 384 })[3]).toEqual(['Найбільша рента за раз', '384']);
});

it('no row without an amount (an older server, or only older matches)', () => {
  for (const answer of [body, { ...body, topRent: null }, { ...body, topRent: 0 }])
    expect(rows(answer)).toHaveLength(4);
});
