/** З963: the pictures the client asks for by name are in the pack it draws each field with. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { hubStill } from '../screens/HubStage.tsx';
import { fieldThumb } from './FieldPicker.tsx';
import { hubArt } from './hubArt.ts';
import { freeFields, packUrl } from './roomSkin.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const PACKS = join(process.cwd(), '../skins/packs');

it.each(freeFields())('%s: still, thumb and drift are in its pack', (skin) => {
  const dir = join(PACKS, packUrl(skin).replace('/skins/', ''));
  const pack = SkinManifest.parse(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
  const { src, drift } = hubStill(skin);
  const asked = [src, fieldThumb(skin) ?? '', ...(drift ? [drift.near, drift.high] : [])];
  const base = packUrl(skin);
  const named = pack.hub === undefined ? [] : [pack.hub.still, pack.hub.thumb];
  if (pack.hub?.drift !== undefined) named.push(pack.hub.drift.near, pack.hub.drift.high);
  expect(asked).toEqual(named.map((f) => `${base}${f}`));
  for (const f of named) expect(existsSync(join(dir, 'assets', f)), f).toBe(true);
});

it('comes from the address of the published packs', () => {
  vi.stubGlobal('__SKIN_DEV_KEY__', null);
  vi.stubEnv('VITE_SKINS_URL', 'https://cdn.example/packs');
  expect(hubArt('skin.reef', 'still')).toMatch(
    /^https:\/\/cdn\.example\/packs\/reef\/[\d.]+\/hub\/still\.webp$/,
  );
});
