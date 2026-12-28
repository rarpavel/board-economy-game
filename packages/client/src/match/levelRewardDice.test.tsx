// @vitest-environment jsdom
/** Issue 211: the dice materials have their final art, so a new level offers to wear them at once. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { LevelReward, type Wear } from './LevelReward.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it.each([
  [10, 'diceMaterial.painted-ceramic'],
  [16, 'diceMaterial.oak'],
  [26, 'diceMaterial.river-glass'],
])('level %i: «Вдягнути» puts on %s', async (level, id) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const wear = vi.fn<Wear>().mockResolvedValue(true);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <LevelReward level={level} wear={wear} />
      </I18nProvider>,
    ),
  );
  await act(async () => host.querySelector('button')?.click());
  expect(wear).toHaveBeenCalledWith('diceMaterial', id);
  expect(host.textContent).toContain('Обрано');
  act(() => root.unmount());
});
