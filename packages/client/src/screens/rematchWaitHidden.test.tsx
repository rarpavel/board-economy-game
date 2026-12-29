// @vitest-environment jsdom
/** Spec §25 З1061: a guest who puts the game away tells the server at once, without waiting for the next question. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { REMATCH_POLL_MS, RematchWait } from './RematchWait.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

it('asks as hidden the moment the page goes to the background, and keeps one question at a time', async () => {
  vi.useFakeTimers();
  localStorage.setItem('rollisle.session', 'tok');
  const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ status: 'waiting' }));
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <I18nProvider locale="uk">
        <RematchWait
          invite="AbCd123456"
          onReady={() => {}}
          onGone={() => {}}
          onHub={() => {}}
          fetchFn={fetchFn}
        />
      </I18nProvider>,
    ),
  );
  await act(async () => vi.advanceTimersByTimeAsync(0));
  const hidden = (): boolean[] =>
    fetchFn.mock.calls.map((c) => String(c[0]).endsWith('/rematch?hidden=1'));
  expect(hidden()).toEqual([false]);

  seen.mockReturnValue('hidden');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(hidden()).toEqual([false, true]);
  await act(async () => vi.advanceTimersByTimeAsync(REMATCH_POLL_MS));
  expect(hidden()).toEqual([false, true, true]);

  act(() => root.unmount());
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(REMATCH_POLL_MS);
  expect(hidden()).toHaveLength(3);
});
