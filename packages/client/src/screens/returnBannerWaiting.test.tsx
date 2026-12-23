// @vitest-environment jsdom
/**
 * Network audit r2 N10: a waiting room left by a closed tab is offered on the hub as the room («Повернутися в
 * кімнату»), and the button rejoins it by its id; a match in play keeps its own words.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKENS } from '../app/endpoint.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { askMyReturn } from '../net/myMatch.ts';
import { ReturnBanner } from './ReturnBanner.tsx';

const ID = '00000000-0000-4000-8000-000000000002';
const answer =
  (body: unknown): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe('askMyReturn', () => {
  it('tells a waiting room from a match, and an older server from both', async () => {
    expect(await askMyReturn('http://x', 't', answer({ matchId: ID, waiting: true }))).toEqual({
      matchId: ID,
      waiting: true,
    });
    expect(await askMyReturn('http://x', 't', answer({ matchId: ID }))).toEqual({
      matchId: ID,
      waiting: false,
    });
    expect(await askMyReturn('http://x', 't', answer({ matchId: ID, waiting: 'yes' }))).toEqual({
      matchId: ID,
      waiting: false,
    });
    expect(await askMyReturn('http://x', 't', answer({ matchId: null, waiting: true }))).toBeNull();
  });
});

describe('ReturnBanner for a waiting room', () => {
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

  const render = async (fetchFn: typeof fetch, onReturn: (id: string) => void): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <ReturnBanner busy={false} onReturn={onReturn} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
  };
  const card = (): Element | null => host.querySelector('[data-testid=return-match]');

  it('names the room and rejoins it by id', async () => {
    const onReturn = vi.fn();
    await render(answer({ matchId: ID, waiting: true }), onReturn);
    expect(card()?.textContent).toContain('Твоя кімната ще чекає');
    const button = card()?.querySelector('button');
    expect(button?.textContent).toBe('Повернутися в кімнату');
    act(() => button?.click());
    expect(onReturn).toHaveBeenCalledWith(ID);
  });

  it('keeps the match words for a match in play', async () => {
    await render(answer({ matchId: ID }), () => undefined);
    expect(card()?.textContent).toContain('Твоя партія ще триває');
    expect(card()?.querySelector('button')?.textContent).toBe('Повернутися в партію');
  });
});
