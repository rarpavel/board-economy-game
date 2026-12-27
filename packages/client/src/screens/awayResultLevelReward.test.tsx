// @vitest-environment jsdom
/**
 * Retention audit r3 L3 (spec §25 З447): «Поки тебе не було» with a new level names what the level opened, before
 * «Зрозуміло», as the results screen does.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { rewardsOfLevel } from '../match/LevelReward.tsx';
import { markJoined } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555556';
const LEVEL = [2, 3, 4, 5, 6, 7, 8, 9, 10].find((n) => rewardsOfLevel(n).length > 0) ?? 2;
const answer = (levelTo: number | null) =>
  ({
    ok: true,
    json: async () => ({
      result: { matchId: ID, place: 2, xp: 120, levelTo, finishedAt: '2026-12-27T10:00:00Z' },
    }),
  }) as Response;

describe('AwayResult level reward', () => {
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
  const render = async (levelTo: number | null): Promise<void> => {
    markJoined(ID);
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <AwayResult fetchFn={vi.fn<typeof fetch>().mockResolvedValue(answer(levelTo))} />
        </I18nProvider>,
      ),
    );
  };

  it('a new level shows its reward before «Зрозуміло»', async () => {
    expect(rewardsOfLevel(LEVEL).length).toBeGreaterThan(0);
    await render(LEVEL);
    const card = host.querySelector('[data-testid="away-result"]');
    const reward = card?.querySelector('[data-testid="results-level-reward"]');
    expect(reward).not.toBeNull();
    const ok = [...(card?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Зрозуміло',
    );
    expect(ok).toBeDefined();
    expect(
      reward !== null && reward !== undefined && ok !== undefined
        ? reward.compareDocumentPosition(ok) & Node.DOCUMENT_POSITION_FOLLOWING
        : 0,
    ).toBeTruthy();
  });

  it('no level, no reward', async () => {
    await render(null);
    expect(host.querySelector('[data-testid="results-level-reward"]')).toBeNull();
  });
});
