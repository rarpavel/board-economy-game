// @vitest-environment jsdom
/** З650: «Твоя статистика» in the profile. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseStats, type ProfileStats } from '../net/stats.ts';
import { Stats } from './Stats.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('profile stats (З650)', () => {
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
  const show = (stats: ProfileStats): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Stats stats={stats} />
        </I18nProvider>,
      ),
    );
  const rows = (): string[][] =>
    [...host.querySelectorAll('dl > div')].map((d) =>
      [...d.children].map((c) => c.textContent ?? ''),
    );

  it('parses the numbers; an unknown role is no role, a malformed body is no answer', () => {
    const body = { matches: 7, wins: 2, role: 'logist', rents: 31 };
    expect(parseStats(body)).toEqual(body);
    expect(parseStats({ ...body, role: 'pilot' })?.role).toBeNull();
    expect(parseStats({ ...body, wins: -1 })).toBeNull();
    expect(parseStats({ appearance: {} })).toBeNull();
    expect(parseStats(null)).toBeNull();
  });

  it('each number has its name', () => {
    show({ matches: 7, wins: 0, role: 'logist', rents: 31 });
    expect(rows()).toEqual([
      ['Дограні партії', '7'],
      ['Перемоги', '0'],
      ['Улюблена роль', 'Логіст'],
      ['Скільки разів тобі платили ренту', '31'],
    ]);
  });

  it('no role row without a role', () => {
    show({ matches: 1, wins: 1, role: null, rents: 0 });
    expect(rows().map((r) => r[0])).not.toContain('Улюблена роль');
  });

  it('a newcomer reads what will appear, without zeros', () => {
    show({ matches: 0, wins: 0, role: null, rents: 0 });
    expect(rows()).toEqual([]);
    expect(host.textContent).toContain('Дограй першу партію');
  });
});
