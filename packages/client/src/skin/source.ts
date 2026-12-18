/**
 * Where the client gets a skin pack and which key it must be signed with.
 *
 * The dev server builds the packs itself, serves them under `/skins/` and signs them with its own key
 * (vite.config.ts skinsDev). A production build takes published packs from `VITE_SKINS_URL`, the directory that
 * holds `<skinId>/<version>/` (#77 decision 7: the base URL is config, not code), and checks them with the release
 * key of packages/skins/src/public-key.ts. Without that variable a build draws no pack: the grey board.
 */
import { SKIN_PUBLIC_KEY } from '@rollisle/skins/public-key';

/** Pack paths in the client start here (loadSkin.ts DEV_SKIN_URL, roomSkin.ts). */
const PACK_ROOT = '/skins/';

export interface SkinSource {
  /** URL of the pack directory, ending in `/`. */
  readonly baseUrl: string;
  /** Ed25519 public key, base64 of the raw 32 bytes. */
  readonly publicKey: string;
}

/** null when this build has nowhere to load the pack from. */
export function skinSource(
  packPath: string,
  devKey: string | null,
  skinsUrl: string | undefined,
  releaseKey: string | null = SKIN_PUBLIC_KEY,
): SkinSource | null {
  if (devKey !== null) return { baseUrl: packPath, publicKey: devKey };
  if (skinsUrl === undefined || skinsUrl === '' || releaseKey === null) return null;
  if (!packPath.startsWith(PACK_ROOT)) return null;
  const root = skinsUrl.endsWith('/') ? skinsUrl : `${skinsUrl}/`;
  return { baseUrl: `${root}${packPath.slice(PACK_ROOT.length)}`, publicKey: releaseKey };
}
