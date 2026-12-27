// @vitest-environment jsdom
/** Scenario audit r7 g3 L-1 (З428): the hub is told when the away result shows, and when it goes. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { markJoined } from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

const ID = '11111111-2222-4333-8444-555555555558';
const answer = () =>
  ({
    ok: true,
    json: async () => ({
      result: { matchId: ID, place: 2, xp: 0, levelTo: null, short: false, byBot: true },
    }),
  }) as Response;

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

it('shown, then gone after «Добре»', async () => {
  markJoined(ID);
  const onShown = vi.fn<(shown: boolean) => void>();
  await act(async () =>
    root.render(
      <I18nProvider locale="uk">
        <AwayResult fetchFn={vi.fn<typeof fetch>().mockResolvedValue(answer())} onShown={onShown} />
      </I18nProvider>,
    ),
  );
  expect(onShown).toHaveBeenLastCalledWith(true);
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="away-result"] button')?.click());
  expect(onShown).toHaveBeenLastCalledWith(false);
});
