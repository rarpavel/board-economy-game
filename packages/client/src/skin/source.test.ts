import { describe, expect, it } from 'vitest';
import { SKIN_PUBLIC_KEY } from '@rollisle/skins/public-key';
import { skinSource } from './source.ts';

const PACK = '/skins/ua/1.0.0/';

describe('skinSource', () => {
  it('the dev server serves its own packs, signed with its own key', () => {
    expect(skinSource(PACK, 'dev-key', undefined)).toEqual({ baseUrl: PACK, publicKey: 'dev-key' });
    expect(skinSource(PACK, 'dev-key', 'https://cdn.example/packs/')).toEqual({
      baseUrl: PACK,
      publicKey: 'dev-key',
    });
  });

  it('a production build without VITE_SKINS_URL draws no pack', () => {
    expect(skinSource(PACK, null, undefined)).toBeNull();
    expect(skinSource(PACK, null, '')).toBeNull();
  });

  it('a production build loads the pack from VITE_SKINS_URL and checks it with the release key', () => {
    expect(SKIN_PUBLIC_KEY).not.toBeNull();
    expect(skinSource(PACK, null, '/skins/')).toEqual({
      baseUrl: PACK,
      publicKey: SKIN_PUBLIC_KEY,
    });
    expect(skinSource(PACK, null, 'https://cdn.example/packs', 'release')).toEqual({
      baseUrl: 'https://cdn.example/packs/ua/1.0.0/',
      publicKey: 'release',
    });
  });

  it('no release key or a path outside the pack root: no pack', () => {
    expect(skinSource(PACK, null, '/skins/', null)).toBeNull();
    expect(skinSource('/elsewhere/ua/1.0.0/', null, '/skins/', 'release')).toBeNull();
  });
});
