import { join } from 'node:path';
import { defineConfig } from 'vite';
import { BUILD_TARGET } from './src/app/browser-support.ts';

/**
 * The phone check (docs/release/phone-check.md) as a small site of its own under `/phone-check/`, built after the game:
 * its files never mix with the game's chunks, whose lists and sizes the build and the budget watch.
 */
export default defineConfig({
  root: join(import.meta.dirname, 'phone-check'),
  base: '/phone-check/',
  publicDir: false,
  define: { __SKIN_DEV_KEY__: 'null' },
  build: {
    target: [...BUILD_TARGET],
    outDir: join(import.meta.dirname, 'dist', 'phone-check'),
    emptyOutDir: true,
  },
});
