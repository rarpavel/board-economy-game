/**
 * #79 / D190 budget: the client's production files (JS, CSS, fonts, HTML in `dist/`) plus every skin pack's
 * `firstFrame` assets, as transferred, must stay within 5 MB. Run after `vite build`
 * (`pnpm --filter @rollisle/client budget`); exits 1 above the budget.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { buildPack, throwawayKeys, transferSize } from '@rollisle/skins/builder';
import { listPacks } from '@rollisle/skins/pack';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const packs = join(root, '..', 'skins', 'packs');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

let clientBytes = 0;
for (const file of walk(dist)) {
  if (file.endsWith('.map')) continue;
  clientBytes += transferSize(relative(dist, file), readFileSync(file));
}
// Tech-lead audit r1 L1: 5 MB is the player's limit (D190), but at about 1 MB it cannot catch a regression (a whole
// library pulled into the client would pass). This ceiling is about 1.5× the client on 23.12 (980 kB); raise it on
// purpose, with the reason in the PR, when the client grows for a feature. 28.12: 1.6 MB, the clay pictures of pawns,
// dice, corners and the fair (93 kB, src/board/pieces).
const CLIENT_CEILING = 1_600_000;
console.log(`client: ${clientBytes} of ${CLIENT_CEILING} bytes transferred`);
let failed = clientBytes > CLIENT_CEILING;
if (failed)
  console.error(`error: client is ${clientBytes} bytes, above the ${CLIENT_CEILING} ceiling`);

const out = mkdtempSync(join(tmpdir(), 'client-budget-'));
try {
  const key = throwawayKeys().privateKey;
  for (const dir of listPacks(packs)) {
    const r = await buildPack(dir, out, key, clientBytes);
    const name = relative(packs, dir);
    console.log(`${name}: client + first frame ${r.budget.total} of ${r.budget.limit} bytes`);
    for (const w of r.budget.warnings) console.warn(`warning: ${w}`);
    for (const e of r.budget.errors) console.error(`error: ${name}: ${e}`);
    if (r.budget.errors.length > 0) failed = true;
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
if (failed) process.exit(1);
