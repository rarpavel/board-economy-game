/** Spec §25 З980: the lazy files a match without a network needs, for the device's copy of the game. */
import { expect, it } from 'vitest';
import { offlineFiles, type BundleLike, type ChunkLike } from './warmFiles.ts';

const chunk = (fileName: string, over: Partial<ChunkLike>): ChunkLike => ({
  type: 'chunk',
  fileName,
  ...over,
});

it('the match on the device and the list of challenges, with what they import', () => {
  const chunks = [
    chunk('index.js', { isEntry: true, imports: ['shared.js'] }),
    chunk('device.js', {
      facadeModuleId: '/r/packages/client/src/device/deviceLink.ts',
      imports: ['bots.js'],
    }),
    chunk('list.js', {
      facadeModuleId: '/r/packages/client/src/challenges/ChallengeList.tsx',
      viteMetadata: { importedCss: new Set(['list.css']), importedAssets: new Set() },
    }),
    chunk('bots.js', {}),
    chunk('other.js', { facadeModuleId: '/r/packages/client/src/screens/Skins.tsx' }),
  ];
  const bundle: BundleLike = Object.fromEntries(chunks.map((c) => [c.fileName, c]));
  expect(offlineFiles(bundle)).toEqual(['device.js', 'bots.js', 'list.js', 'list.css']);
});
