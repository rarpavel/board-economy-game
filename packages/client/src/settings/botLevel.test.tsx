// @vitest-environment jsdom
/** #97 decisions 4, 5: «Рівень ботів» in Settings and the level the solo bots get. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { loadBotLevel, parseBotLevel, setBotLevelLock } from '../net/botLevel.ts';
import { BotLevelSetting } from './BotLevelSetting.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = { get: async (): Promise<string | null> => 'tok' };

describe('bot level API', () => {
  it('reads only known levels', () => {
    expect(parseBotLevel({ level: 'medium', lock: null, effective: 'medium' })).toEqual({
      level: 'medium',
      lock: null,
      effective: 'medium',
    });
    expect(parseBotLevel({ level: 'hard', lock: null, effective: 'hard' })).toBeNull();
    expect(parseBotLevel({ level: 'easy', lock: 'x', effective: 'easy' })).toBeNull();
    expect(parseBotLevel(null)).toBeNull();
  });

  it('GET with the session; PUT sends the lock; failures are null', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ level: 'easy', lock: 'medium', effective: 'medium' }),
    );
    expect((await loadBotLevel('https://s', tokens, f))?.effective).toBe('medium');
    expect(f.mock.calls[0]?.[0]).toBe('https://s/api/profile/bot-level');
    expect((f.mock.calls[0]?.[1]?.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer tok',
    );
    await setBotLevelLock('https://s', tokens, null, f);
    expect(f.mock.calls[1]?.[1]?.method).toBe('PUT');
    expect(JSON.parse(String(f.mock.calls[1]?.[1]?.body))).toEqual({ lock: null });
    expect(
      await loadBotLevel('https://s', tokens, async () => new Response(null, { status: 503 })),
    ).toBeNull();
    expect(await loadBotLevel('https://s', { get: async () => null }, f)).toBeNull();
  });
});

describe('Settings → «Рівень ботів»', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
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
    for (let i = 0; i < 6; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const render = async (fetchFn: typeof fetch): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BotLevelSetting fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
  };

  it('offers «Авто за результатом» and the four levels, and saves a lock', async () => {
    let lock: string | null = null;
    const f = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'PUT') lock = (JSON.parse(String(init.body)) as { lock: string }).lock;
      return Response.json({ level: 'intermediate', lock, effective: lock ?? 'intermediate' });
    });
    await render(f);
    const box = host.querySelector('[data-testid=bot-level-setting]');
    const options = () => [...(box?.querySelectorAll<HTMLElement>('[role=option]') ?? [])];
    const chosen = () => box?.querySelector('[role=option][aria-selected=true]')?.textContent;
    expect(options().map((o) => o.textContent)).toEqual([
      'Авто: під твою гру',
      'Легкий',
      'Проміжний',
      'Середній',
      'Складний',
    ]);
    expect(chosen()).toBe('Авто: під твою гру');
    await act(async () => {
      box?.querySelector<HTMLElement>('[role=combobox]')?.click();
    });
    await act(async () => {
      options()
        .find((o) => o.textContent === 'Середній')
        ?.click();
    });
    await flush();
    expect(lock).toBe('medium');
    expect(chosen()).toBe('Середній');
  });

  it('hidden when the server does not answer', async () => {
    await render(async () => new Response(null, { status: 401 }));
    expect(host.querySelector('[data-testid=bot-level-setting]')).toBeNull();
  });
});
