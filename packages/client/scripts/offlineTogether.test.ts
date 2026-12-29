/** Spec §25 З1000: the form that starts a match on one device opens without a network, so its chunk is in the copy. */
import { expect, it } from 'vitest';
import { offlineFiles, type BundleLike } from './warmFiles.ts';

it('the offline copy holds the form of the people round one device', () => {
  const bundle = {
    'form.js': {
      type: 'chunk',
      fileName: 'form.js',
      isEntry: false,
      facadeModuleId: '/r/packages/client/src/device/TogetherForm.tsx',
      imports: [],
      dynamicImports: [],
    },
  } as unknown as BundleLike;
  expect(offlineFiles(bundle)).toEqual(['form.js']);
});
