// @vitest-environment jsdom
/** Spec §25 З980, D1244: when the hub offers a match on this device, and what it starts. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGINE_VERSION } from '@rollisle/engine';
import { TOKENS } from '../app/endpoint.ts';
import { deviceStorage, resetStoragesForTest } from '../app/storage.ts';
import { DEVICE_MATCH_KEY } from '../device/deviceMatch.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomEnd } from '../net/connection.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('a match on the device, on the hub (З980)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const onDevice = vi.fn();
  const onSolo = vi.fn();
  const onFirstGame = vi.fn();
  beforeEach(() => {
    resetStoragesForTest(null, null);
    // From 768 px the ways to play are on the page itself, not in a sheet.
    vi.stubGlobal('innerWidth', 1366);
    vi.stubGlobal('innerHeight', 768);
    vi.spyOn(TOKENS, 'get').mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    onDevice.mockReset();
    onSolo.mockReset();
  });

  const render = async (
    onLine: boolean,
    notice: RoomEnd | null = null,
    fork = false,
  ): Promise<void> => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);
    const { Home } = await import('./Home.tsx');
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Home
            notice={notice}
            busy={false}
            onCreate={() => undefined}
            onJoin={() => undefined}
            onSolo={onSolo}
            onChallenge={() => undefined}
            onDevice={onDevice}
            {...(fork ? { onFirstGame } : {})}
          />
        </I18nProvider>,
      ),
    );
  };
  const at = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
  const text = (): string => host.textContent;

  it('with a connection the hub is as it was', async () => {
    await render(true);
    expect([at('device-start'), at('device-offer'), at('device-note')]).toEqual([null, null, null]);
    expect(text()).toContain('Почати з ботами');
  });

  it('without internet: only the device, with the word about rewards first', async () => {
    await render(false);
    expect(at('device-offer')).not.toBeNull();
    expect(at('device-note')?.textContent).toContain('Досвіду, нагород, ліги й статистики');
    expect(text()).not.toContain('Почати з ботами');
    expect(at('solo-notimers')).toBeNull();
    act(() => at('device-start')?.click());
    expect(onDevice).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'solo', seats: 4, level: 'easy' }),
    );
    expect(onSolo).not.toHaveBeenCalled();
  });

  it.each(['network', 'serverBusy', 'serverFull'] as const)(
    'online, but the server does not take the match (%s): both ways',
    async (notice) => {
      await render(true, notice);
      expect(at('device-start')).not.toBeNull();
      expect(text()).toContain('Почати з ботами');
    },
  );

  it('the first-run question without internet starts nothing by itself: the note comes first', async () => {
    deviceStorage().setItem('rl.forkPending', '1');
    await render(false, null, true);
    const yes = [...host.querySelectorAll('button')].find((b) => /навчальн/.test(b.textContent));
    expect(yes).toBeDefined();
    act(() => yes?.click());
    expect(onDevice).not.toHaveBeenCalled();
    expect(onFirstGame).not.toHaveBeenCalled();
    expect(at('device-note')).not.toBeNull();
  });

  it('with a network but no room on the server the player picks where a challenge runs', async () => {
    await render(true, 'serverFull');
    act(() => at('challenges-open')?.click());
    const here = document.querySelector<HTMLInputElement>('[data-testid="challenge-on-device"]');
    const sheet = document.querySelector('[data-testid="challenge-sheet"]');
    expect(sheet?.querySelector('[data-testid="device-note"]')).not.toBeNull();
    act(() => here?.click());
    expect(sheet?.querySelector('[data-testid="device-note"]')).toBeNull();
  });

  it('an unfinished match is offered with a connection too, and a new one says it takes its place', async () => {
    deviceStorage().setItem(
      DEVICE_MATCH_KEY,
      JSON.stringify({
        v: 1,
        engine: ENGINE_VERSION,
        matchId: 'device-x',
        state: { round: 7, status: 'playing' },
      }),
    );
    await render(true);
    expect(at('device-saved')?.textContent).toContain('раунд 7');
    act(() => at('device-saved')?.querySelector('button')?.click());
    expect(onDevice).toHaveBeenCalledWith('saved');
    await render(false);
    act(() => root.unmount());
    root = createRoot(host);
    await render(false);
    expect(at('device-note')?.textContent).toContain('зникне');
  });
});
