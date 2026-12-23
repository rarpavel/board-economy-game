// @vitest-environment jsdom
/** Clarity audit r2 menus H2: a gone stored seat names no friend, and the hub drops it while «Поки тебе не було» shows. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { joinFailure } from '../net/connection.ts';
import { markJoined } from '../net/lastResult.ts';
import { uk } from '../i18n/uk.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555555';
const answer = (xp: number, levelTo: number | null = 2) =>
  ({
    ok: true,
    json: async () => ({
      result: { matchId: ID, place: 1, xp, levelTo, finishedAt: '2026-12-23T10:00:00Z' },
    }),
  }) as Response;

describe('gone stored seat (clarity audit r2 menus H2)', () => {
  it('is its own notice, without a friend or a code', () => {
    expect(joinFailure({ code: 'seatGone', message: 'seat gone' })).toBe('seatGone');
    expect(uk['ui.room.seatGone']).not.toMatch(/друг|код/);
  });

  it('AwayResult reports when it shows and when it is dismissed', async () => {
    resetStoragesForTest(null, null);
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    const host = document.createElement('div');
    document.body.append(host);
    const root: Root = createRoot(host);
    const seen: boolean[] = [];
    markJoined(ID);
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <AwayResult
            fetchFn={vi.fn<typeof fetch>().mockResolvedValue(answer(180))}
            onShown={(s) => seen.push(s)}
          />
        </I18nProvider>,
      ),
    );
    expect(seen.at(-1)).toBe(true);
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="away-result"] button')?.click());
    expect(seen.at(-1)).toBe(false);
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
});
