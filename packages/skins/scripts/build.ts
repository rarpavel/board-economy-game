/**
 * Builds every pack under `packs/` into `dist/` (#77). Signs with `SKIN_SIGNING_KEY` (base64 PKCS#8 DER of an
 * Ed25519 key) or, without it, with a throwaway key. `SKIN_CLIENT_BYTES`: the client's first-frame bytes (#79).
 * Writes the public half to `dist/signing-public-key.txt` for scripts/verify.ts.
 */
import { createPublicKey } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPack } from '../src/builder/build.ts';
import {
  privateKeyFromBase64,
  publicKeyToBase64,
  throwawayKeys,
} from '../src/builder/integrity.ts';
import { listPacks } from '../src/pack.ts';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const secret = process.env['SKIN_SIGNING_KEY'];
let key;
if (secret !== undefined && secret !== '') {
  key = privateKeyFromBase64(secret);
} else {
  key = throwawayKeys().privateKey;
  console.warn('SKIN_SIGNING_KEY is not set: signing with a throwaway key');
}
const clientBytes = Number(process.env['SKIN_CLIENT_BYTES'] ?? '0');
if (!Number.isSafeInteger(clientBytes) || clientBytes < 0)
  throw new Error('SKIN_CLIENT_BYTES must be a non-negative integer');

mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'signing-public-key.txt'), `${publicKeyToBase64(createPublicKey(key))}\n`);
let failed = false;
for (const dir of listPacks(join(root, 'packs'))) {
  const r = await buildPack(dir, dist, key, clientBytes);
  console.log(`${r.outDir}: first frame ${r.budget.total} of ${r.budget.limit} bytes`);
  for (const w of r.budget.warnings) console.warn(`warning: ${w}`);
  for (const e of r.budget.errors) console.error(`error: ${e}`);
  if (r.budget.errors.length > 0) failed = true;
}
if (failed) process.exit(1);
