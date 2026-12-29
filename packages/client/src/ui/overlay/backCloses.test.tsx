// @vitest-environment jsdom
/** Spec §25 З636: «back» goes through the layers one by one: the replay, then the sheet under it, then the hub's own. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeOnBack, useBackCloses } from './backCloses.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const closed = vi.fn<(name: string) => void>();
function Layer({ name, open }: { readonly name: string; readonly open: boolean }) {
  useBackCloses(() => closed(name), open);
  return null;
}

let root: Root;
const show = (sheet: boolean, replay: boolean): void =>
  act(() =>
    root.render(
      <>
        <Layer name="sheet" open={sheet} />
        {replay && <Layer name="replay" open />}
      </>,
    ),
  );
const back = async (): Promise<void> => {
  const popped = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
  history.back();
  await popped;
};
const entry = (): unknown => (history.state as { rlLayer?: number }).rlLayer;

beforeEach(() => {
  closed.mockClear();
  root = createRoot(document.createElement('div'));
  // The hub's own entry for «Профіль» (Home.tsx).
  history.pushState({ rlHubScreen: true }, '');
});
afterEach(() => act(() => root.unmount()));

it('a closed layer takes neither an entry nor «back»', () => {
  show(false, false);
  expect(entry()).toBeUndefined();
  expect(closeOnBack()).toBe(false);
});

it('the replay, then the sheet; the entry of the hub screen is still there', async () => {
  show(true, false);
  show(true, true);
  await back();
  expect(closeOnBack()).toBe(true);
  expect(closed.mock.calls).toEqual([['replay']]);
  show(true, false);
  await back();
  expect(closeOnBack()).toBe(true);
  expect(closed.mock.calls).toEqual([['replay'], ['sheet']]);
  show(false, false);
  expect(history.state).toEqual({ rlHubScreen: true });
  expect(closeOnBack()).toBe(false);
});

it('a layer closed on screen leaves its entry for the next one', () => {
  show(true, false);
  const length = history.length;
  show(false, false);
  show(true, false);
  expect(history.length).toBe(length);
});
