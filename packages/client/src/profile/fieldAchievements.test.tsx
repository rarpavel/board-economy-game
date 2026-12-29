// @vitest-environment jsdom
/** Spec §25 З910 (D1170–D1172): the group «Поля» of the achievements, and its missing boards. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseAchievements, type AchievementView } from '../net/achievements.ts';
import { Achievements } from './Achievements.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPEN = '2026-12-28T10:00:00.000Z';
const G01: AchievementView = { id: 'G01', count: 1, target: 1, unlockedAt: OPEN };
const F01: AchievementView = { id: 'F01', count: 1, target: 1, unlockedAt: OPEN };
const F91: AchievementView = {
  id: 'F91',
  count: 3,
  target: 5,
  unlockedAt: null,
  left: ['skin.space', 'skin.steam'],
};
const F92: AchievementView = {
  id: 'F92',
  count: 0,
  target: 5,
  unlockedAt: null,
  left: ['skin.ua', 'skin.island', 'skin.fantasy', 'skin.space', 'skin.steam'],
};

describe('parseAchievements: board rows', () => {
  it('accepts F ids with `left`; a `left` that is not a list of strings is dropped, the row stays', () => {
    expect(parseAchievements({ achievements: [G01, F01, F91] })).toEqual([G01, F01, F91]);
    const bare: AchievementView = { id: 'F91', count: 3, target: 5, unlockedAt: null };
    for (const left of ['skin.ua', 7, null, { 0: 'skin.ua' }])
      expect(parseAchievements({ achievements: [{ ...bare, left }] })).toEqual([bare]);
    const [mixed] = parseAchievements({ achievements: [{ ...bare, left: ['skin.ua', 7] }] }) ?? [];
    expect(mixed).toMatchObject(bare);
    expect(mixed?.left ?? []).not.toContain(7);
  });
});

describe('the group «Поля»', () => {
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
  const show = (list: readonly AchievementView[]): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Achievements list={list} />
        </I18nProvider>,
      ),
    );
  const groups = (): (string | null)[] =>
    [...host.querySelectorAll('[data-testid=ach-group] summary .profile-sub')].map(
      (g) => g.textContent,
    );

  it('is the last group; a server without board rows shows no such group', () => {
    show([F01, F91, G01]);
    expect(groups()).toEqual(['Гра', 'Поля']);
    show([G01]);
    expect(groups()).toEqual(['Гра']);
  });

  it('a started «all boards» names the boards still to go; not started or open, it does not', () => {
    show([F01, F91, F92]);
    const text = [...host.querySelectorAll('[data-testid=achievement]')].map(
      (r) => r.textContent ?? '',
    );
    expect(text[0]).toContain('Рідні краї');
    expect(text[0]).toContain('Нагорода: Соняхи');
    expect(text[1]).toMatch(/Лишилось: Далека колонія.*Мідна гавань/);
    expect(text[1]).not.toContain('Україна');
    expect(text[0]).not.toContain('Лишилось');
    expect(text[2]).toContain('Скрізь удома');
    expect(text[2]).not.toContain('Лишилось');
  });
});
