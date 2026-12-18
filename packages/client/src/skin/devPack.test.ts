/** The pack URLs the client asks for exist as source packs with that id and version (a stale URL = a grey board). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEV_SKIN_URL } from './loadSkin.ts';
import { DEFAULT_ROOM_SKIN, packUrl } from './roomSkin.ts';

function sourceManifest(url: string): { id: string; version: string; firstFrame: string[] } {
  const m = /^\/skins\/([a-z0-9-]+)\/(\d+\.\d+\.\d+)\/$/.exec(url);
  if (m === null) throw new Error(`not a pack URL: ${url}`);
  const path = fileURLToPath(
    new URL(`../../../skins/packs/${m[1] ?? ''}/${m[2] ?? ''}/manifest.json`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, 'utf8')) as {
    id: string;
    version: string;
    firstFrame: string[];
  };
}

describe('pack URLs', () => {
  it('the Ukrainian pack URL points at a pack in the repository with rendered buildings', () => {
    expect(packUrl(DEFAULT_ROOM_SKIN)).toBe(DEV_SKIN_URL);
    const m = sourceManifest(DEV_SKIN_URL);
    expect(m.id).toBe('ua');
    expect(m.firstFrame.some((id) => id.startsWith('buildings/') && id.endsWith('.webp'))).toBe(
      true,
    );
  });

  it('the island pack URL points at a pack in the repository', () => {
    const url = packUrl('skin.island');
    expect(sourceManifest(url).id).toBe('island');
  });
});
