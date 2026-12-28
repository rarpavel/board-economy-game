/**
 * Builds Rollisle.app for a Mac with Apple silicon and zips it (`pnpm package:mac`, on macOS). The signature is ad hoc:
 * without a paid Apple account the first start needs «Open Anyway» (docs/ops/apps.md).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { packager } from '@electron/packager';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';

const here = import.meta.dirname;
const out = join(here, 'out');
const work = join(out, 'iconset.iconset');
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });

rmSync(out, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
for (const size of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const px = String(size * scale);
    const name = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
    run('sips', '-z', px, px, join(here, 'icon.png'), '--out', join(work, name));
  }
}
const icon = join(out, 'icon.icns');
run('iconutil', '-c', 'icns', work, '-o', icon);

const [dir] = await packager({
  dir: here,
  out,
  name: 'Rollisle',
  platform: 'darwin',
  arch: 'arm64',
  appBundleId: 'com.ralevio.rollisle',
  // Back from Google in the player's browser (main.cjs, packages/client/public/app-return.js).
  protocols: [{ name: 'Rollisle sign-in', schemes: ['com.ralevio.rollisle'] }],
  appCategoryType: 'public.app-category.board-games',
  icon,
  asar: true,
  prune: true,
  // The app is these files; everything else here only builds it.
  ignore: (path) => path !== '' && !['/package.json', '/main.cjs', '/offline.html'].includes(path),
});
const bundle = join(dir, 'Rollisle.app');
await flipFuses(bundle, {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
});
// Electron's template says the app may ask for these; the game never does.
for (const what of [
  'AudioCapture',
  'BluetoothAlways',
  'BluetoothPeripheral',
  'Camera',
  'Microphone',
]) {
  run('plutil', '-remove', `NS${what}UsageDescription`, join(bundle, 'Contents/Info.plist'));
}
run('codesign', '--force', '--deep', '--sign', '-', bundle);
run('codesign', '--verify', '--deep', '--strict', bundle);
run('ditto', '-c', '-k', '--keepParent', bundle, join(out, 'Rollisle-mac.zip'));
