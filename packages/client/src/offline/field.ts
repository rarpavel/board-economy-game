/**
 * The field of a match on the device (spec §25 З980): the player's own, or, without a network, one whose pack is in the
 * device's copy of the game, so the board is not left without its pictures.
 */
import { bundledSite } from '../app/siteOrigin.ts';
import { packBase } from '../skin/hubArt.ts';
import { drawRandomField, freeFields, randomFieldOn } from '../skin/roomSkin.ts';
import { COPY_PREFIX } from './serve.ts';

/** `fields` whose pack is in the device's copy, in the same order; all of them when a network brings the rest. */
async function fieldsHere(
  fields: readonly string[],
  onLine: boolean,
  copies: Pick<CacheStorage, 'keys' | 'open'> | undefined,
  base: (skin: string) => string | null,
): Promise<readonly string[]> {
  // The iPhone app has every pack inside it and keeps no copy (З982).
  if (onLine || copies === undefined || bundledSite() !== null) return fields;
  try {
    const names = (await copies.keys()).filter((n) => n.startsWith(COPY_PREFIX));
    const caches = await Promise.all(names.map((n) => copies.open(n)));
    const here = await Promise.all(
      fields.map(async (skin) => {
        const pack = base(skin);
        if (pack === null) return false;
        const found = await Promise.all(
          caches.map((c) => c.match(`${pack}manifest.json`, { ignoreVary: true })),
        );
        return found.some((r) => r !== undefined);
      }),
    );
    return fields.filter((_, i) => here[i]);
  } catch {
    // No Cache Storage: the browser's own cache may still have the pack.
    return fields;
  }
}

export async function fieldOnDevice(
  own: string,
  onLine: boolean = navigator.onLine,
  copies: Pick<CacheStorage, 'keys' | 'open'> | undefined = globalThis.caches,
  base: (skin: string) => string | null = packBase,
): Promise<string> {
  return (await fieldsHere([own, ...freeFields()], onLine, copies, base))[0] ?? own;
}

/**
 * «Випадкове» (З1001): a match on the device has started on `played`, so the next one gets another field; without a
 * network one of those the device has, or every match would fall back to the same one. Off: nothing changes.
 */
export async function drawNextField(
  played: string,
  onLine: boolean = navigator.onLine,
  copies: Pick<CacheStorage, 'keys' | 'open'> | undefined = globalThis.caches,
  base: (skin: string) => string | null = packBase,
): Promise<void> {
  if (!randomFieldOn()) return;
  const fields = await fieldsHere(freeFields(), onLine, copies, base);
  // The player may have picked a field by name meanwhile.
  if (randomFieldOn()) drawRandomField(undefined, undefined, fields, played);
}
