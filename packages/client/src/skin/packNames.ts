/**
 * Spec §25 З750: a pack's names (cells, groups) without its pictures, for a screen that has no board. Not loadSkin.ts:
 * that one brings PixiJS. The same check of the signature (verify.ts).
 */
import type { SkinManifest } from '@rollisle/skins';
import { retryImport } from '../app/retryImport.ts';
import { packUrl } from './roomSkin.ts';
import { skinSource } from './source.ts';
import { verifiedManifest } from './verify.ts';

/** Null when this build has no packs, or the pack does not load or verify. */
export async function loadPackNames(roomSkin: string): Promise<SkinManifest | null> {
  const source = skinSource(
    packUrl(roomSkin),
    __SKIN_DEV_KEY__,
    import.meta.env['VITE_SKINS_URL'] as string | undefined,
  );
  if (source === null) return null;
  try {
    // A dropped request or a server's 5xx is asked again, as loadSkin.ts does.
    const text = await retryImport(async () => {
      const res = await fetch(`${source.baseUrl}manifest.json`);
      if (res.status >= 500) throw new Error(`skin manifest: HTTP ${res.status}`);
      return res.ok ? res.text() : null;
    });
    const manifest = text === null ? null : await verifiedManifest(text, source.publicKey);
    return manifest === null || (manifest.draft && !import.meta.env.DEV) ? null : manifest;
  } catch {
    return null;
  }
}
