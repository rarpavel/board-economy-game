// @vitest-environment jsdom
/** Retention audit M1: the hub says the level and the weekly goals once the player has XP, and opens «Профіль». */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { HubProgress } from './HubProgress.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const json = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
const server = (xpTotal: number) =>
  vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/api/goals')
      ? json({
          goals: [
            { slot: 0, id: 'W01', group: 'game', target: 3, progress: 1, done: false },
            { slot: 1, id: 'W02', group: 'game', target: 1, progress: 1, done: true },
            { slot: 2, id: 'W11', group: 'together', target: 1, progress: 0, done: false },
          ],
          canReplace: true,
          resetsAt: '2026-12-28T00:00:00Z',
        })
      : json({ level: 3, stars: 0, xpTotal, xp: 40, next: 300 }),
  );

describe('HubProgress', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const render = async (fetchFn: typeof fetch, onOpen = vi.fn()): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <HubProgress fetchFn={fetchFn} onOpen={onOpen} />
        </I18nProvider>,
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const line = () => host.querySelector('[data-testid="hub-progress"]');

  it('«Рів. 3 · Цілі тижня 1 / 3» opens the profile', async () => {
    const onOpen = vi.fn();
    await render(server(500), onOpen);
    expect(line()?.textContent).toBe('Рів. 3 · Цілі тижня 1 / 3');
    act(() => (line() as HTMLButtonElement | null)?.click());
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('nothing before the first XP, or without an answer', async () => {
    await render(server(0));
    expect(line()).toBeNull();
    await render(vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    expect(line()).toBeNull();
  });
});
