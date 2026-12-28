// @vitest-environment jsdom
/** З600: the room SDK is a chunk of its own; its failed load is told like no connection, or cured by one reload. */
import { afterEach, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { roomSdk } from './roomSdk.ts';

type Sdk = Awaited<ReturnType<typeof roomSdk>>;
const sdk = {} as Sdk;
const dropped = new TypeError('Failed to fetch dynamically imported module');
const never = (): Promise<Sdk> => Promise.reject(dropped);

afterEach(() => {
  sessionStorage.clear();
  resetStoragesForTest();
});

it('tries again after a dropped request', async () => {
  const load = vi.fn(never).mockRejectedValueOnce(dropped).mockResolvedValue(sdk);
  const reload = vi.fn();
  expect(await roomSdk(load, async () => true, reload, [0])).toBe(sdk);
  expect(reload).not.toHaveBeenCalled();
});

it('without a network fails like a join and never reloads the page', async () => {
  const reload = vi.fn();
  await expect(roomSdk(never, async () => false, reload, [])).rejects.toBe(dropped);
  expect(reload).not.toHaveBeenCalled();
});

it('reloads once when the site answers and the module still fails (WebKit keeps the failure)', async () => {
  const reload = vi.fn();
  void roomSdk(never, async () => true, reload, []);
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  // The reloaded page fails again: the join says so instead of a loop.
  await expect(roomSdk(never, async () => true, reload, [])).rejects.toBe(dropped);
  expect(reload).toHaveBeenCalledOnce();
});

it('after an SDK that loads, the match screen’s code may reload the page again', async () => {
  sessionStorage.setItem('rl.reloadedForCode', '1');
  await roomSdk(async () => sdk);
  expect(sessionStorage.getItem('rl.reloadedForCode')).toBeNull();
});
