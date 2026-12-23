// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Profile } from './Profile.tsx';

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

describe('«Профіль → Вигляд» (issue 116 decision 4, D182)', () => {
  it('chooses an owned title: the preview shows it and the row says «Обрано»', async () => {
    let worn: Record<string, string> = {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/api/items'))
        return Response.json({ owned: ['title.housewarming'] });
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { slot: string; itemId: string };
        worn = { ...worn, [body.slot]: body.itemId };
      }
      return Response.json({ appearance: worn });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Profile onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const tabs = [...host.querySelectorAll('[role=tab]')].map((b) => b.textContent);
    expect(tabs).toEqual(['Рамка', 'Титул', 'Колір фішки', 'Кубики']);
    act(() => host.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]?.click());
    const row = (): HTMLElement | undefined =>
      [...host.querySelectorAll<HTMLElement>('.wardrobe li')].find((li) =>
        li.textContent?.startsWith('Новосілля'),
      );
    expect(row()?.querySelector('button')?.textContent).toBe('Обрати');
    const locked = [...host.querySelectorAll<HTMLElement>('.wardrobe li')].find((li) =>
      li.textContent?.startsWith('Вдала угода'),
    );
    expect(locked?.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Відкриється на рівні 8',
    );
    act(() => row()?.querySelector('button')?.click());
    await flush();
    expect(row()?.querySelector('button')?.textContent).toBe('Обрано');
    expect(host.querySelector('[data-testid=appearance-title]')?.textContent).toBe('Новосілля');
  });

  it("no server answer: «Немає зв'язку», Esc goes back", async () => {
    const onBack = vi.fn();
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Profile onBack={onBack} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid=appearance-offline]')).not.toBeNull();
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(onBack).toHaveBeenCalledOnce();
  });
});

describe('achievements in the profile (issue 113, UX v2 §4.3)', () => {
  it('«Досягнення · 1 з 2», open with date and reward, locked with progress', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const u = String(url);
      if (u.endsWith('/api/items')) return Response.json({ owned: [] });
      if (u.endsWith('/api/profile/achievements'))
        return Response.json({
          achievements: [
            { id: 'G01', count: 1, target: 1, unlockedAt: '2026-12-10T10:00:00.000Z' },
            { id: 'G05', count: 3, target: 25, unlockedAt: null },
          ],
        });
      return Response.json({ appearance: {} });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Profile onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const section = host.querySelector('[data-testid=achievements]');
    expect(section?.querySelector('h2')?.textContent).toBe('Досягнення · 1 з 2');
    const [first, second] = [...host.querySelectorAll('[data-testid=achievement]')];
    expect(first?.textContent).toContain('Перший крок');
    expect(first?.textContent).toContain('Нагорода: Перші кроки');
    expect(first?.textContent).toContain('Відкрито');
    expect(second?.getAttribute('data-open')).toBe('false');
    expect(second?.textContent).toContain('Ще закрито · 3 / 25');
  });
});

describe('weekly goals in the profile (issue 114, UX v2 §4.3)', () => {
  it('shows progress and replaces a «Гра» goal once', async () => {
    const view = (replaced: boolean) => ({
      week: '2026-W51',
      goals: [
        {
          slot: 0,
          id: replaced ? 'W08' : 'W01',
          group: 'game',
          target: replaced ? 10 : 3,
          progress: 0,
          done: false,
        },
        { slot: 1, id: 'W02', group: 'game', target: 1, progress: 1, done: true },
        { slot: 2, id: 'W11', group: 'social', target: 1, progress: 0, done: false },
      ],
      canReplace: !replaced,
      resetsAt: '2026-12-21T00:00:00.000Z',
    });
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (u.endsWith('/api/items')) return Response.json({ owned: [] });
      if (u.endsWith('/api/goals/replace')) {
        expect(init?.body).toBe(JSON.stringify({ slot: 0 }));
        return Response.json(view(true));
      }
      if (u.endsWith('/api/goals')) return Response.json(view(false));
      return Response.json({ appearance: {} });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Profile onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const rows = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[data-testid=goal]')];
    expect(rows().map((r) => r.querySelector('strong')?.textContent)).toEqual([
      'Заверши 3 партії',
      'Збери повну групу',
      'Заверши партію з другом',
    ]);
    expect(rows()[1]?.textContent).toContain('Виконано');
    // Any open goal can be replaced, «Разом» too (retention audit r1 M7, З148); not a done one.
    expect(rows().map((r) => r.querySelector('button')?.textContent ?? null)).toEqual([
      'Замінити',
      null,
      'Замінити',
    ]);
    act(() => rows()[0]?.querySelector('button')?.click());
    // Menus clarity audit r1 M10: it asks first.
    act(() =>
      document.querySelector<HTMLButtonElement>('[data-testid=goal-replace-ask-confirm]')?.click(),
    );
    await flush();
    expect(rows()[0]?.querySelector('strong')?.textContent).toBe('Отримай ренту 10 разів');
    expect(rows()[0]?.textContent).toContain('0 / 10');
    expect(host.querySelectorAll('[data-testid=goal] button')).toHaveLength(0);
  });
});
