/**
 * Verifies every built pack in `dist/` (#77, D92): manifest hash, Ed25519 signature, file hashes.
 * Public key: `SKIN_VERIFY_PUBLIC_KEY` (base64 raw 32 bytes, e.g. a throwaway key in DRY_RUN) or the release
 * key in src/public-key.ts. Prints `<skinId>/<version>` of each verified pack.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { integrityProblems } from '../src/builder/integrity.ts';
import { SKIN_PUBLIC_KEY } from '../src/public-key.ts';

const dist = join(import.meta.dirname, '..', 'dist');
const fromEnv = process.env['SKIN_VERIFY_PUBLIC_KEY'];
const publicKey = fromEnv !== undefined && fromEnv !== '' ? fromEnv : SKIN_PUBLIC_KEY;
if (publicKey === null) {
  console.error(
    'No public key: set SKIN_PUBLIC_KEY in src/public-key.ts or SKIN_VERIFY_PUBLIC_KEY',
  );
  process.exit(1);
}
let failed = false;
for (const id of readdirSync(dist, { withFileTypes: true })) {
  if (!id.isDirectory()) continue;
  for (const v of readdirSync(join(dist, id.name), { withFileTypes: true })) {
    if (!v.isDirectory()) continue;
    const dir = join(dist, id.name, v.name);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const problems = integrityProblems(manifest, publicKey, (p) =>
      existsSync(join(dir, p)) ? readFileSync(join(dir, p)) : null,
    );
    for (const p of problems) console.error(`${id.name}/${v.name}: ${p}`);
    if (problems.length > 0) failed = true;
    else console.log(`${id.name}/${v.name}`);
  }
}
if (failed) process.exit(1);
