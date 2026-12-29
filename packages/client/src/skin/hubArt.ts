/**
 * З963: the pictures of a field outside a match (its still on the hub, the small one of the picker, what drifts around
 * the island) lie in its pack, so a new field adds nothing to the client. They are asked for by name, without the
 * manifest: the hub shows them as early as when they were files of the client, from the same server and as long cached.
 */
import { packUrl } from './roomSkin.ts';
import { skinSource } from './source.ts';

/** Directory of the pack that draws a room skin; null when this build has no packs. */
export const packBase = (skin: string): string | null =>
  skinSource(
    packUrl(skin),
    __SKIN_DEV_KEY__,
    import.meta.env['VITE_SKINS_URL'] as string | undefined,
  )?.baseUrl ?? null;

export type HubArt = 'still' | 'thumb' | 'near' | 'high';

/** URL of a field's picture. A build without packs has none: the address answers 404 and the water stays plain. */
export const hubArt = (skin: string, art: HubArt): string =>
  `${packBase(skin) ?? packUrl(skin)}hub/${art}.webp`;
