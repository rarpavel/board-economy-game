/**
 * The client that lies inside the iPhone app (apps/ios, ADR 0011): `dist-app/` with the site's address and the skin
 * packs beside the page. `pnpm --filter @rollisle/client build:app`, then `pnpm --dir apps/ios sync`.
 *
 * The packs are signed with a key made here and forgotten: the app's own signature covers them, so the release key is
 * not needed, and the client checks them the same way. APP_VERSION names the build in reports; VITE_SERVER_URL and
 * VITE_SITE_ORIGIN point it elsewhere for tests.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { buildPack, throwawayKeys } from '@rollisle/skins/builder';
import { packUrls } from '../src/skin/roomSkin.ts';

const root = join(import.meta.dirname, '..');
const out = join(root, 'dist-app');
const site = process.env['VITE_SITE_ORIGIN'] ?? 'https://play.rollisle.com';

const keys = throwawayKeys();
process.env['SKIN_BUNDLE_KEY'] = keys.publicKey;
process.env['VITE_SITE_ORIGIN'] = site;
process.env['VITE_SERVER_URL'] ??= `${site}/game`;
process.env['VITE_RELEASE'] = `ios-${process.env['APP_VERSION'] ?? 'dev'}`;

rmSync(out, { recursive: true, force: true });
await build({ root, build: { outDir: out } });
// Only the versions this client asks for (З922): the older ones serve open tabs of the site, and nobody opens them here.
// The packs' text files are named and hashed in the manifests, so they are copied as built.
for (const url of packUrls())
  await buildPack(
    join(root, '..', 'skins', 'packs', url.replace(/^\/skins\//, '')),
    join(out, 'skins'),
    keys.privateKey,
  );
