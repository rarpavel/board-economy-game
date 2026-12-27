// @vitest-environment jsdom
/** Issue 100 (spec §25 З491): opening «Як грати» counts once per opening, with where it was opened; closing does not. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { analytics } from '../analytics/instance.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { HowToPlay } from './HowToPlay.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.restoreAllMocks());

it.each([
  { dialog: false, source: 'settings' },
  { dialog: true, source: 'menu' },
])('«Як грати» from $source', ({ dialog, source }) => {
  const track = vi.spyOn(analytics(), 'track').mockImplementation(() => undefined);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <HowToPlay dialog={dialog} />
      </I18nProvider>,
    ),
  );
  const button = host.querySelector<HTMLButtonElement>('[data-testid=how-to-play] > button');
  act(() => button?.click());
  expect(track.mock.calls).toEqual([['glossary_open', { source }]]);
  act(() => button?.click());
  expect(track).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
  host.remove();
});
