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
console.log(`client: ${clientBytes} bytes transferred`);

const out = mkdtempSync(join(tmpdir(), 'client-budget-'));
let failed = false;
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
