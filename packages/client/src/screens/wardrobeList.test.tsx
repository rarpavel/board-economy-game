// @vitest-environment jsdom
/** Scenario audit r6 group 7 L7 (spec §25 З477): the wardrobe's tiles are items of a list inside the tab panel. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Profile } from './Profile.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

it('every wardrobe tile is an item of a plain list inside the tab panel', async () => {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/api/items')
      ? Response.json({ owned: [] })
      : Response.json({ appearance: {} }),
  );
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Profile onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 5; i++) await act(async () => Promise.resolve());
  const tiles = [...host.querySelectorAll('.wardrobe-tile')];
  expect(tiles.length).toBeGreaterThan(0);
  for (const li of tiles) {
    const list = li.parentElement;
    expect(list?.tagName).toBe('UL');
    expect(list?.hasAttribute('role')).toBe(false);
    expect(list?.closest('[role=tabpanel]')).not.toBeNull();
  }
});
