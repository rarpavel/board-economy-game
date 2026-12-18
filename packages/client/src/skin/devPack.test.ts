/** The pack URLs the client asks for exist as source packs with that id and version (a stale URL = a grey board). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEV_SKIN_URL } from './loadSkin.ts';
import { DEFAULT_ROOM_SKIN, packUrl } from './roomSkin.ts';

function sourceManifest(url: string): { id: string; version: string } {
  const m = /^\/skins\/([a-z0-9-]+)\/(\d+\.\d+\.\d+)\/$/.exec(url);
  if (m === null) throw new Error(`not a pack URL: ${url}`);
  const path = fileURLToPath(
    new URL(`../../../skins/packs/${m[1] ?? ''}/${m[2] ?? ''}/manifest.json`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, 'utf8')) as { id: string; version: string };
}

describe('pack URLs', () => {
  it('the Ukrainian pack is 0.2.0, the one with rendered buildings', () => {
    expect(DEV_SKIN_URL).toBe('/skins/ua/0.2.0/');
    expect(packUrl(DEFAULT_ROOM_SKIN)).toBe(DEV_SKIN_URL);
    expect(sourceManifest(DEV_SKIN_URL)).toMatchObject({ id: 'ua', version: '0.2.0' });
  });

  it('the island pack URL points at a pack in the repository', () => {
    const url = packUrl('skin.island');
    expect(sourceManifest(url).id).toBe('island');
  });
});
