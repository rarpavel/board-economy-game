// @vitest-environment jsdom
/**
 * Backlog C15 (spec §25 З455): a friend who sat in the waiting room and was gone before «Старт» hears on the hub how
 * that match ended, as one whose match screen opened here. Backlog C09 (З456): a match an update stopped is told once
 * with `ui.hub.away.cancelled` instead of a place and XP. Backlog C18 (З458): a match closed because nobody played says
 * `ui.hub.away.idle` the same way.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { isAwayResult, markResultSeen, markWaited, parseCancelled } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555557';
const STOPPED = '11111111-2222-4333-8444-555555555558';
const answer = (body: unknown) =>
  ({
    ok: true,
    json: async () => body,
  }) as Response;
const result = {
  matchId: ID,
  place: 2,
  xp: 30,
  levelTo: null,
  finishedAt: '2026-12-27T10:00:00Z',
};

describe('AwayResult for a waiting room and a stopped match', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    resetStoragesForTest(null, null);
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
  const render = async (fetchFn: typeof fetch): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <AwayResult fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
  };

  it('a match whose waiting room this device sat in is told (C15); one it never saw is not', async () => {
    expect(isAwayResult(ID)).toBe(false);
    markWaited(ID);
    expect(isAwayResult(ID)).toBe(true);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer({ result, cancelled: null })));
    expect(host.querySelector('[data-testid="away-result"]')?.textContent).toContain(
      'Поки тебе не було, партію завершено',
    );
    markResultSeen(ID);
    expect(isAwayResult(ID)).toBe(false);
  });

  it('parses `cancelled`; an older server or a bad id reads as none', () => {
    expect(parseCancelled({ result: null, cancelled: { matchId: STOPPED } })).toEqual({
      matchId: STOPPED,
      why: 'update',
    });
    expect(parseCancelled({ cancelled: { matchId: STOPPED, why: 'idle' } })).toEqual({
      matchId: STOPPED,
      why: 'idle',
    });
    expect(parseCancelled({ result: null })).toBeNull();
    expect(parseCancelled({ cancelled: { matchId: 'x' } })).toBeNull();
  });

  it('a stopped match of this device says so once (C09), then is seen', async () => {
    markWaited(STOPPED);
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(answer({ result, cancelled: { matchId: STOPPED } }));
    await render(fetchFn);
    const card = host.querySelector('[data-testid="away-cancelled"]');
    expect(card?.textContent).toContain(
      'Гру оновили, і цю партію не вдалося продовжити. Вона не рахується',
    );
    expect(host.querySelector('[data-testid="away-result"]')).toBeNull();
    await act(async () => {
      (card?.querySelector('button') as HTMLButtonElement).click();
    });
    expect(host.querySelector('[data-testid="away-cancelled"]')).toBeNull();
    expect(isAwayResult(STOPPED)).toBe(false);
  });

  it('a stopped match of another device is not told', async () => {
    await render(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(answer({ result: null, cancelled: { matchId: STOPPED } })),
    );
    expect(host.querySelector('[data-testid="away-cancelled"]')).toBeNull();
  });

  it('a match closed because nobody played says so (C18)', async () => {
    markWaited(STOPPED);
    await render(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(answer({ result, cancelled: { matchId: STOPPED, why: 'idle' } })),
    );
    expect(host.querySelector('[data-testid="away-cancelled"]')?.textContent).toContain(
      'У цій партії ніхто не ходив, тому її закрито. Вона не рахується',
    );
  });
});
