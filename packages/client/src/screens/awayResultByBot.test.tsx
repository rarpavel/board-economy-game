// @vitest-environment jsdom
/** Retention audit r3 M1 (З269): a match a bot played for the player is news on the hub, with the reason for 0 XP. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { markJoined, parseLastResult } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555557';
const answer = (byBot: boolean | undefined) =>
  ({
    ok: true,
    json: async () => ({
      result: { matchId: ID, place: 3, xp: 0, levelTo: null, short: false, byBot },
    }),
  }) as Response;

describe('AwayResult, 0 XP because a bot played (r3 M1)', () => {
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

  it('parses `byBot` only with 0 XP; missing means false', () => {
    const base = { matchId: ID, place: 1, levelTo: null };
    expect(parseLastResult({ result: { ...base, xp: 0, byBot: true } })?.byBot).toBe(true);
    expect(parseLastResult({ result: { ...base, xp: 5, byBot: true } })?.byBot).toBe(false);
    expect(parseLastResult({ result: { ...base, xp: 0 } })?.byBot).toBe(false);
  });

  it('the card shows the place and why there is no XP', async () => {
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(true)));
    const text = host.querySelector('[data-testid="away-result"]')?.textContent ?? '';
    expect(text).toContain('3');
    expect(text).toContain('XP не нараховано: понад половину твоїх ходів зіграв бот');
    expect(text).not.toContain('+0 XP');
  });

  it('a 0 XP match without the reason (left on purpose) is still no news', async () => {
    markJoined(ID);
    await render(vi.fn<typeof fetch>().mockResolvedValue(answer(undefined)));
    expect(host.querySelector('[data-testid="away-result"]')).toBeNull();
  });
});
