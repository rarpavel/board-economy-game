// @vitest-environment jsdom
/** Retention audit H3: the hub tells once how a match ended that this device joined and never showed the results of. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { isAwayResult, markJoined, markResultSeen, parseLastResult } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555555';
const answer = (xp: number, levelTo: number | null = 2) =>
  ({
    ok: true,
    json: async () => ({
      result: { matchId: ID, place: 1, xp, levelTo, finishedAt: '2026-12-23T10:00:00Z' },
    }),
  }) as Response;

describe('lastResult storage and parsing', () => {
  beforeEach(() => resetStoragesForTest(null, null));

  it('a joined match without shown results is news once', () => {
    expect(isAwayResult(ID)).toBe(false);
    markJoined(ID);
    expect(isAwayResult(ID)).toBe(true);
    markResultSeen(ID);
    expect(isAwayResult(ID)).toBe(false);
  });

  it('rejects a malformed answer', () => {
    expect(parseLastResult({ result: null })).toBeNull();
    expect(
      parseLastResult({ result: { matchId: 'x', place: 1, xp: 1, levelTo: null } }),
    ).toBeNull();
    expect(parseLastResult({ result: { matchId: ID, place: 0, xp: 1, levelTo: null } })).toBeNull();
    expect(
      parseLastResult({ result: { matchId: ID, place: 2, xp: 50, levelTo: null } })?.place,
    ).toBe(2);
  });
});

describe('AwayResult card', () => {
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

  it('shows place, XP and the new level, and goes away for good on «Зрозуміло»', async () => {
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(180)));
    const card = host.querySelector('[data-testid="away-result"]');
    expect(card?.textContent).toContain('Поки тебе не було, партію завершено');
    expect(card?.textContent).toContain('Перемога · +180 XP');
    expect(card?.textContent).toContain('Новий рівень 2!');
    const ok = [...(card?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Зрозуміло',
    );
    act(() => ok?.click());
    expect(host.querySelector('[data-testid="away-result"]')).toBeNull();
    expect(isAwayResult(ID)).toBe(false);
  });

  it('nothing for a match not joined here, seen here, or left with no XP', async () => {
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(180)));
    expect(host.querySelector('[data-testid="away-result"]')).toBeNull();
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(0, null)));
    expect(host.querySelector('[data-testid="away-result"]')).toBeNull();
  });
});
