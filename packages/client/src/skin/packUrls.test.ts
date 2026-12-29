/** З922: the iPhone app carries only the packs in this list, so a field left out of it would open without a board. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { COSMETICS } from '@rollisle/skins';
import { expect, it } from 'vitest';
import { drawable, packUrl, packUrls } from './roomSkin.ts';

const SKINS = join(import.meta.dirname, '../../../skins');

it('names the pack of every field a player can open, once, and each is on disk', () => {
  const fields = COSMETICS.filter((i) => i.class === 'skin' && drawable(i.id)).map((i) => i.id);
  expect(fields.length).toBeGreaterThan(0);
  expect([...packUrls()].sort()).toEqual([...new Set(fields.map((id) => packUrl(id)))].sort());
  // `/skins/ua/1.3.0/` on the site is `packs/ua/1.3.0` in the repository.
  for (const url of packUrls())
    expect(existsSync(join(SKINS, url.replace('/skins/', 'packs/'), 'manifest.json'))).toBe(true);
});
