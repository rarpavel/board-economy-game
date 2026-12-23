// @vitest-environment jsdom
/**
 * Scenario audit r2 group 3 M-2: the hub is told when «Твоя партія ще триває» shows, so it drops «Партія вже йде.
 * Попроси друга покликати тебе…», which the card under it contradicts.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '00000000-0000-4000-8000-000000000002';
const answer =
  (body: unknown): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe('ReturnBanner onShown', () => {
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

  it.each([
    [{ matchId: ID }, true],
    [{ matchId: null }, false],
  ])('answer %j → shown %s', async (body, shown) => {
    const onShown = vi.fn();
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            onShown={onShown}
            fetchFn={answer(body)}
          />
        </I18nProvider>,
      ),
    );
    expect(onShown).toHaveBeenLastCalledWith(shown);
  });

  it('says it is gone once unmounted', async () => {
    const onShown = vi.fn();
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner
            busy={false}
            onReturn={() => undefined}
            onShown={onShown}
            fetchFn={answer({ matchId: ID })}
          />
        </I18nProvider>,
      ),
    );
    expect(onShown).toHaveBeenLastCalledWith(true);
    act(() => root.render(<I18nProvider locale="uk">{null}</I18nProvider>));
    expect(onShown).toHaveBeenLastCalledWith(false);
  });
});
