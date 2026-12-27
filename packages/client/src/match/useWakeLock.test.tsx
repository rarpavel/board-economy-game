// @vitest-environment jsdom
/** З501: the screen stays on during a match, and only then. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class Lock {
  released = false;
  release = vi.fn(async () => {
    this.released = true;
  });
}

let locks: Lock[];
let visibility: DocumentVisibilityState;
const request = vi.fn<(type: string) => Promise<Lock>>();
const held = (): number => locks.filter((l) => !l.released).length;

function Match({ active }: { readonly active: boolean }) {
  useWakeLock(active);
  return null;
}

let root: Root;
const render = (active: boolean): Promise<void> =>
  act(async () => root.render(<Match active={active} />));
const fire = (type: string): Promise<void> =>
  act(async () => void document.dispatchEvent(new Event(type)));
async function show(state: DocumentVisibilityState): Promise<void> {
  visibility = state;
  // The browser itself releases the lock of a hidden page.
  if (state === 'hidden') for (const l of locks) l.released = true;
  await fire('visibilitychange');
}

beforeEach(() => {
  locks = [];
  visibility = 'visible';
  request.mockReset().mockImplementation(async () => {
    const lock = new Lock();
    locks.push(lock);
    return lock;
  });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  root = createRoot(document.createElement('div'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  Reflect.deleteProperty(navigator, 'wakeLock');
  vi.restoreAllMocks();
});

it('holds one lock while the match runs and lets it go at the end', async () => {
  await render(false);
  expect(request).not.toHaveBeenCalled();
  await render(true);
  expect(request).toHaveBeenCalledWith('screen');
  await fire('pointerup');
  expect(request).toHaveBeenCalledTimes(1);
  await render(false);
  expect(held()).toBe(0);
  await fire('pointerup');
  await fire('visibilitychange');
  expect(request).toHaveBeenCalledTimes(1);
});

it('lets the lock go when the player leaves the match screen', async () => {
  await render(true);
  expect(held()).toBe(1);
  await act(async () => root.render(null));
  expect(held()).toBe(0);
});

it('takes the lock again when the tab is back, and never while it is hidden', async () => {
  await render(true);
  await show('hidden');
  await fire('pointerup');
  expect(request).toHaveBeenCalledTimes(1);
  await show('visible');
  expect(request).toHaveBeenCalledTimes(2);
  expect(held()).toBe(1);
});

it('asks again on the next tap after a refusal (Safari before the first tap)', async () => {
  request.mockRejectedValueOnce(new DOMException('no tap yet', 'NotAllowedError'));
  await render(true);
  expect(held()).toBe(0);
  await fire('pointerup');
  expect(held()).toBe(1);
});

it('lets go of a lock granted after the match has ended', async () => {
  let grant: (lock: Lock) => void = () => {};
  request.mockImplementationOnce(() => new Promise((resolve) => (grant = resolve)));
  await render(true);
  await render(false);
  const late = new Lock();
  await act(async () => grant(late));
  expect(late.released).toBe(true);
});

it('does nothing where the browser has no Wake Lock', async () => {
  Reflect.deleteProperty(navigator, 'wakeLock');
  await render(true);
  await fire('pointerup');
  await render(false);
  expect(request).not.toHaveBeenCalled();
});
