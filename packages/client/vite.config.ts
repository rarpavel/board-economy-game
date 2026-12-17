import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { buildPack, throwawayKeys } from '@rollisle/skins/builder';
import { listPacks } from '@rollisle/skins/pack';
// #128 decision 3: one list of browser floors for the build and the old-browser banner.
import { BUILD_TARGET } from './src/app/browser-support.ts';

const SKINS = join(import.meta.dirname, '..', 'skins');
const DEV_DIST = join(SKINS, 'dist', 'dev');
const TYPES: Readonly<Record<string, string>> = {
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

/**
 * Dev server only (#79): builds every skin pack with a throwaway key, serves it under `/skins/` and hands the
 * public key to the client as `__SKIN_DEV_KEY__`. Production builds carry no pack: they load a published, signed
 * release pack, and the stage B draft pack is refused there (#77 decision 3).
 */
function skinsDev(): Plugin {
  return {
    name: 'rollisle-skins-dev',
    // Not under Vitest, which also loads this config in serve mode.
    apply: (_config, env) => env.command === 'serve' && process.env['VITEST'] === undefined,
    async config() {
      const keys = throwawayKeys();
      for (const dir of listPacks(join(SKINS, 'packs')))
        await buildPack(dir, DEV_DIST, keys.privateKey);
      return { define: { __SKIN_DEV_KEY__: JSON.stringify(keys.publicKey) } };
    },
    configureServer(server) {
      server.middlewares.use('/skins/', (req, res, next) => {
        let rel: string;
        try {
          rel = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
        } catch {
          next();
          return;
        }
        const path = normalize(join(DEV_DIST, rel));
        if (!path.startsWith(DEV_DIST + sep) || !existsSync(path) || !statSync(path).isFile()) {
          next();
          return;
        }
        const ext = path.slice(path.lastIndexOf('.'));
        res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
        createReadStream(path).pipe(res);
      });
    },
  };
}

/**
 * Grey client (#46). The game server URL comes from `VITE_SERVER_URL`; without it the client uses port 2567 on the
 * host that served the page (`pnpm --filter @rollisle/server start`).
 */
export default defineConfig({
  plugins: [skinsDev()],
  // Replaced by skinsDev() on the dev server; null elsewhere (no skin pack).
  define: { __SKIN_DEV_KEY__: 'null' },
  build: { target: [...BUILD_TARGET] },
  // #72: deploys build the client twice, for `/` and for its own copy at `/b/<build>/` (VITE_BASE).
  base: process.env['VITE_BASE'] ?? '/',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
