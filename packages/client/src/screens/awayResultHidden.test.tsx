// @vitest-environment jsdom
/**
 * Scenario audit r5 group 3 L-1 (З389): while «Твоя партія ще триває» shows, an earlier match's away result waits;
 * once the card goes it is asked for again (the match that just ended may be the news now).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import * as lastResult from '../net/lastResult.ts';
import { AwayResult } from './AwayResult.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RESULT = {
  matchId: '00000000-0000-4000-8000-000000000009',
  place: 2,
  xp: 80,
  byBot: false,
  levelTo: null,
} as unknown as lastResult.LastResult;

describe('AwayResult beside the return card', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    vi.spyOn(lastResult, 'isAwayResult').mockReturnValue(true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const card = (): Element | null => host.querySelector('[data-testid=away-result]');
  const render = (hidden: boolean): Promise<void> =>
    act(async () => {
      root.render(
        <I18nProvider locale="uk">
          <AwayResult hidden={hidden} />
        </I18nProvider>,
      );
      await new Promise((r) => setTimeout(r, 0));
    });

  it('waits while the card shows and asks again once it goes', async () => {
    const load = vi.spyOn(lastResult, 'loadLastResult').mockResolvedValue(RESULT);
    await render(true);
    expect(card()).toBeNull();
    const asked = load.mock.calls.length;
    await render(false);
    expect(load.mock.calls.length).toBeGreaterThan(asked);
    expect(card()).not.toBeNull();
  });
});
