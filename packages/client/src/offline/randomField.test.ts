// @vitest-environment jsdom
/** Spec §25 З1001: «Випадкове» for the matches on the device, with and without a network. */
import { beforeEach, describe, expect, it } from 'vitest';
import { resetStoragesForTest } from '../app/storage.ts';
import {
  drawRandomField,
  freeFields,
  randomFieldOn,
  roomSkinPref,
  setRoomSkinPref,
} from '../skin/roomSkin.ts';
import { drawNextField, fieldOnDevice } from './field.ts';
import { COPY_PREFIX } from './serve.ts';

const base = (skin: string): string => `/packs/${skin}/`;
/** A copy of the game with the packs of `skins`. */
const copyWith = (skins: readonly string[]): Pick<CacheStorage, 'keys' | 'open'> =>
  ({
    keys: () => Promise.resolve([`${COPY_PREFIX}x`, 'other']),
    open: () =>
      Promise.resolve({
        match: (url: string) =>
          Promise.resolve(
            skins.some((s) => url === `${base(s)}manifest.json`) ? new Response('{}') : undefined,
          ),
      }),
  }) as never;

beforeEach(() => resetStoragesForTest(null, null));

describe('the next field of matches on the device (З1001)', () => {
  it('a field picked by name stays', async () => {
    const [, second = ''] = freeFields();
    setRoomSkinPref(second);
    await drawNextField(second, true);
    expect(roomSkinPref()).toBe(second);
    expect(randomFieldOn()).toBe(false);
  });

  it('«Випадкове» never plays the same field twice in a row', async () => {
    drawRandomField();
    for (let i = 0; i < 10; i++) {
      const played = await fieldOnDevice(roomSkinPref(), true);
      await drawNextField(played, true);
      expect(roomSkinPref()).not.toBe(played);
      expect(randomFieldOn()).toBe(true);
    }
  });

  it('without a network goes round the fields the device has', async () => {
    const here = freeFields().slice(1, 3);
    const copies = copyWith(here);
    drawRandomField();
    const played: string[] = [];
    for (let i = 0; i < 6; i++) {
      const field = await fieldOnDevice(roomSkinPref(), false, copies, base);
      played.push(field);
      await drawNextField(field, false, copies, base);
    }
    expect(new Set(played)).toEqual(new Set(here));
    expect(played.every((f, i) => f !== played[i - 1])).toBe(true);
  });

  it('with one field on the device plays on it', async () => {
    const [, , only = ''] = freeFields();
    const copies = copyWith([only]);
    drawRandomField();
    await drawNextField(only, false, copies, base);
    expect(await fieldOnDevice(roomSkinPref(), false, copies, base)).toBe(only);
  });
});
