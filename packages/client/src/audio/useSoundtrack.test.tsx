// @vitest-environment jsdom
/** Spec §25 З580: the page's soundtrack follows the field, and a field that flips for a moment does not cut it. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setRoomSkinPref, useRoomSkinPref } from '../skin/roomSkin.ts';
import { audio } from './engine.ts';
import { SETTLE_MS, useSoundtrack } from './useSoundtrack.ts';

function Page({ room }: { readonly room: string | null }) {
  const own = useRoomSkinPref();
  useSoundtrack(room ?? own);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('a field picked in «Скіни» is heard; a room on the default field for a moment is not', () => {
  const set = vi.spyOn(audio(), 'setSoundtrack');
  const root = createRoot(document.createElement('div'));
  const show = (room: string | null) => act(() => root.render(<Page room={room} />));
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  show(null);
  expect(set.mock.lastCall).toEqual(['skin.ua']);
  act(() => setRoomSkinPref('skin.island'));
  wait(SETTLE_MS);
  expect(set.mock.lastCall).toEqual(['skin.island']);

  const calls = set.mock.calls.length;
  show('skin.ua');
  wait(SETTLE_MS - 100);
  show('skin.island');
  wait(SETTLE_MS * 2);
  expect(set).toHaveBeenCalledTimes(calls);

  act(() => root.unmount());
  expect(set.mock.lastCall).toEqual([null]);
});
