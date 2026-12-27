// @vitest-environment jsdom
/** Retention audit r2 M4 (З261): the hub card says when a match was too short for goals and achievements. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { markJoined, parseLastResult } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555556';
const answer = (short: boolean | undefined) =>
  ({
    ok: true,
    json: async () => ({
      result: {
        matchId: ID,
        place: 1,
        xp: 40,
        levelTo: null,
        short,
        finishedAt: '2026-12-20T10:00:00Z',
      },
    }),
  }) as Response;

describe('AwayResult, short match', () => {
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

  it('parses `short`, missing means false', () => {
    const base = { matchId: ID, place: 1, xp: 1, levelTo: null };
    expect(parseLastResult({ result: { ...base, short: true } })?.short).toBe(true);
    expect(parseLastResult({ result: base })?.short).toBe(false);
  });

  it('a short match says why goals and achievements did not count', async () => {
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(true)));
    expect(host.querySelector('[data-testid="away-result"]')?.textContent).toContain(
      'Партія закінчилась зарано, тому цілі й досягнення не зараховано',
    );
  });

  it('a full match has no such line', async () => {
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(false)));
    const text = host.querySelector('[data-testid="away-result"]')?.textContent ?? '';
    expect(text).toContain('Перемога');
    expect(text).not.toContain('зарано');
  });
});
