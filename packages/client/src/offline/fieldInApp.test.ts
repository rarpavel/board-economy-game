// @vitest-environment jsdom
/** Spec §25 З982: the iPhone app has the packs inside it and keeps no copy, so without a network any field will do. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import { drawRandomField, freeFields, roomSkinPref } from '../skin/roomSkin.ts';
import { drawNextField, fieldOnDevice } from './field.ts';

const noCopy = { keys: () => Promise.resolve([]) } as unknown as Pick<
  CacheStorage,
  'keys' | 'open'
>;

beforeEach(() => resetStoragesForTest(null, null));
afterEach(() => vi.unstubAllEnvs());

it('«Випадкове» gives another field each time', async () => {
  vi.stubEnv('VITE_SITE_ORIGIN', 'https://play.example.test');
  drawRandomField();
  for (let i = 0; i < 6; i++) {
    const played = await fieldOnDevice(roomSkinPref(), false, noCopy);
    expect(played).toBe(roomSkinPref());
    await drawNextField(played, false, noCopy);
    expect(roomSkinPref()).not.toBe(played);
    expect(freeFields()).toContain(roomSkinPref());
  }
});

it('a browser without a copy yet stays on the field it has just drawn', async () => {
  drawRandomField();
  const played = roomSkinPref();
  await drawNextField(played, false, noCopy);
  expect(roomSkinPref()).toBe(played);
});
