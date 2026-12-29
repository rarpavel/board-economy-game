/// <reference types="vitest/config" />
import { createReadStream, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { build, defineConfig, type Plugin } from 'vite';
import { buildPack, throwawayKeys } from '@rollisle/skins/builder';
import { listPacks } from '@rollisle/skins/pack';
// #128 decision 3: one list of browser floors for the build and the old-browser banner.
import { BUILD_TARGET } from './src/app/browser-support.ts';
import { thirdPartyNotices } from './scripts/notices.ts';
import { warmFilesList } from './scripts/warmFiles.ts';

const SKINS = join(import.meta.dirname, '..', 'skins');
/**
 * One directory per dev server: each signs with its own throwaway key, so two servers at once (the e2e config runs
 * two) must not overwrite each other's packs, or the first one's client refuses every manifest.
 */
const DEV_DIST = join(SKINS, 'dist', 'dev', String(process.pid));
const TYPES: Readonly<Record<string, string>> = {
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

/** Drops the pack builds of dev servers that are no longer running (their process id is gone). */
function removeStaleDevDists(): void {
  const root = join(SKINS, 'dist', 'dev');
  if (!existsSync(root)) return;
  for (const name of readdirSync(root)) {
    const pid = Number(name);
    let alive = Number.isSafeInteger(pid) && pid > 0;
    if (alive) {
      try {
        process.kill(pid, 0);
      } catch (e) {
        alive = (e as NodeJS.ErrnoException).code === 'EPERM';
      }
    }
    if (!alive) rmSync(join(root, name), { recursive: true, force: true });
  }
}

/**
 * Dev server only (#79): builds every skin pack with a throwaway key, serves it under `/skins/` and hands the
 * public key to the client as `__SKIN_DEV_KEY__`. Production builds carry no pack: they load published, signed
 * packs from `VITE_SKINS_URL` (src/skin/source.ts) and refuse a draft pack (#77 decision 3).
 */
function skinsDev(): Plugin {
  return {
    name: 'rollisle-skins-dev',
    // Not under Vitest, which also loads this config in serve mode.
    apply: (_config, env) =>
      env.command === 'serve' && env.isPreview !== true && process.env['VITEST'] === undefined,
    async config() {
      removeStaleDevDists();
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

const SW_ENTRY = join(import.meta.dirname, 'src', 'push', 'sw.ts');

/** The service worker (issue 120) as one classic script, built on its own so it shares no chunk with the app. */
async function buildWorker(minify: boolean): Promise<string> {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    root: import.meta.dirname,
    build: {
      write: false,
      minify,
      target: [...BUILD_TARGET],
      lib: { entry: SW_ENTRY, formats: ['iife'], name: 'rollisleWorker', fileName: () => 'sw.js' },
    },
  });
  const first = Array.isArray(out) ? out[0] : out;
  const chunk = first !== undefined && 'output' in first ? first.output[0] : undefined;
  if (chunk === undefined || chunk.type !== 'chunk')
    throw new Error('service worker build gave no chunk');
  return chunk.code;
}

/** Serves `/sw.js` on the dev server and emits it at the root of every build (`${base}sw.js`). */
function serviceWorker(): Plugin {
  return {
    name: 'rollisle-service-worker',
    configureServer(server) {
      if (process.env['VITEST'] !== undefined) return;
      server.middlewares.use('/sw.js', (_req, res) => {
        buildWorker(false).then(
          (code) => {
            res.setHeader('Content-Type', 'text/javascript');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(code);
          },
          (e: unknown) => {
            res.statusCode = 500;
            res.end(String(e));
          },
        );
      });
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: await buildWorker(true) });
    },
  };
}

/**
 * Grey client (#46). The game server URL comes from `VITE_SERVER_URL`; without it the client uses port 2567 on the
 * host that served the page (`pnpm --filter @rollisle/server start`).
 */
export default defineConfig({
  plugins: [skinsDev(), serviceWorker(), thirdPartyNotices(), warmFilesList()],
  // Replaced by skinsDev() on the dev server; null elsewhere: a build loads published packs from VITE_SKINS_URL.
  // The build for the iPhone app has its packs beside it and their key here (scripts/app-bundle.ts).
  define: { __SKIN_DEV_KEY__: JSON.stringify(process.env['SKIN_BUNDLE_KEY'] ?? null) },
  // #74: the deploy builds hidden source maps (no sourceMappingURL) only to upload them to Sentry; it deletes them
  // before publishing, so the site never serves them.
  build: {
    target: [...BUILD_TARGET],
    sourcemap: process.env['VITE_SOURCEMAPS'] === 'hidden' ? 'hidden' : false,
  },
  // #72: deploys build the client twice, for `/` and for its own copy at `/b/<build>/` (VITE_BASE).
  base: process.env['VITE_BASE'] ?? '/',
  // Tech-lead audit r1 M2: a second dev server of the project (the e2e's scripted pair) keeps its own dependency
  // cache. Sharing one, each server re-optimised it for its own config, and a page of the other then asked for deps
  // of the old hash, got «Outdated Optimize Dep» and reloaded in the middle of a test ("Execution context was
  // destroyed" in openPlay, on random tests).
  ...(process.env['VITE_CACHE_DIR'] === undefined
    ? {}
    : { cacheDir: process.env['VITE_CACHE_DIR'] }),
  server: {
    port: 5173,
    strictPort: true,
    // The match screen is a lazy chunk with most of the client behind it (board, Pixi, motion). Transformed on the
    // first visit instead, it held a busy machine's tab on «Готуємо поле…» for seconds (e2e under parallel load).
    warmup: { clientFiles: ['./src/screens/MatchScreen.tsx'] },
  },
  preview: { port: 4173, strictPort: true },
  // З781: tests draw English screens without waiting for the texts' own file.
  test: { setupFiles: ['./src/i18n/withEnglish.ts'] },
});
