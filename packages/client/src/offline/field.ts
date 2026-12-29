/**
 * The field of a match on the device (spec §25 З980): the player's own, or, without a network, one whose pack is in the
 * device's copy of the game, so the board is not left without its pictures.
 */
import { packBase } from '../skin/hubArt.ts';
import { freeFields } from '../skin/roomSkin.ts';
import { COPY_PREFIX } from './serve.ts';

export async function fieldOnDevice(
  own: string,
  onLine: boolean = navigator.onLine,
  copies: Pick<CacheStorage, 'keys' | 'open'> | undefined = globalThis.caches,
  base: (skin: string) => string | null = packBase,
): Promise<string> {
  if (onLine || copies === undefined) return own;
  try {
    const names = (await copies.keys()).filter((n) => n.startsWith(COPY_PREFIX));
    for (const skin of [own, ...freeFields()]) {
      const pack = base(skin);
      if (pack === null) continue;
      for (const name of names) {
        const cache = await copies.open(name);
        if ((await cache.match(`${pack}manifest.json`, { ignoreVary: true })) !== undefined)
          return skin;
      }
    }
  } catch {
    // No Cache Storage: the browser's own cache may still have the pack.
  }
  return own;
}
