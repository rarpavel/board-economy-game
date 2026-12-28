/** З600: which built files the hub fetches ahead for the first match. */
import { expect, it } from 'vitest';
import { warmFiles, type BundleLike, type ChunkLike } from './warmFiles.ts';

const meta = (css: string[], assets: string[]) => ({
  importedCss: new Set(css),
  importedAssets: new Set(assets),
});
const chunk = (fileName: string, over: Partial<ChunkLike>): ChunkLike => ({
  type: 'chunk',
  fileName,
  ...over,
});
const PIXI = '/r/node_modules/pixi.js/lib';
const bundle = (...chunks: ChunkLike[]): BundleLike =>
  Object.fromEntries(chunks.map((c) => [c.fileName, c]));

const entry = chunk('index.js', {
  isEntry: true,
  imports: ['shared.js'],
  viteMetadata: meta(['index.css'], ['still.webp']),
});
const room = chunk('sdk.js', { facadeModuleId: '/r/node_modules/@colyseus/sdk/build/index.mjs' });
const match = chunk('match.js', {
  facadeModuleId: '/r/packages/client/src/screens/MatchScreen.tsx',
  imports: ['shared.js', 'board.js'],
  viteMetadata: meta(['match.css', 'index.css'], ['fair.webp', 'latin.woff2']),
});

it('lists the lazy files of the first match, without what the page has loaded', () => {
  const files = warmFiles(
    bundle(
      entry,
      room,
      match,
      chunk('shared.js', {}),
      chunk('board.js', {}),
      chunk('gl.js', { facadeModuleId: `${PIXI}/rendering/renderers/gl/WebGLRenderer.mjs` }),
      chunk('gpu.js', { facadeModuleId: `${PIXI}/rendering/renderers/gpu/WebGPURenderer.mjs` }),
      { type: 'asset', fileName: 'index.css' },
    ),
  );
  expect(files).toEqual({
    room: ['sdk.js'],
    match: ['match.js', 'match.css', 'board.js', 'gl.js'],
    pictures: ['fair.webp'],
  });
});

it('fails the build when the hub pulled the SDK or the match screen in', () => {
  expect(() => warmFiles(bundle(entry, room))).toThrow(/lazy/);
  expect(() => warmFiles(bundle(entry, match))).toThrow(/lazy/);
});
