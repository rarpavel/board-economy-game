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
// dice, corners and the fair (93 kB, src/board/pieces). 29.12: 1.7 MB, the hub pictures of the sixth field (86 kB,
// З960); a player loads only their own field's still. Before a seventh field the stills move into the skin packs.
const CLIENT_CEILING = 1_700_000;
console.log(`client: ${clientBytes} of ${CLIENT_CEILING} bytes transferred`);
let failed = clientBytes > CLIENT_CEILING;
if (failed)
  console.error(`error: client is ${clientBytes} bytes, above the ${CLIENT_CEILING} ceiling`);

// З600: what the page itself asks for before the hub shows (its scripts and styles). PixiJS once came in with a one-line
// import and made this a third larger, unseen, because the total above stayed the same. 28.12: 253 kB. Code that only a
// room or a match needs belongs behind a dynamic import (app/App.tsx, net/roomSdk.ts), not under a raised ceiling.
// 29.12: 249 kB without the English texts (З781), and a ceiling that notices when they come back.
const FIRST_LOAD_CEILING = 260_000;
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const firstFiles = [
  ...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="\/(assets\/[^"]+)"/g),
].map((m) => m[1] ?? '');
const firstLoad = ['index.html', ...firstFiles].reduce(
  (sum, file) => sum + transferSize(file, readFileSync(join(dist, file))),
  0,
);
console.log(`first load: ${firstLoad} of ${FIRST_LOAD_CEILING} bytes transferred`);
if (firstFiles.length === 0 || firstLoad > FIRST_LOAD_CEILING) {
  console.error(
    `error: the page asks for ${firstLoad} bytes in ${firstFiles.length} files at first`,
  );
  failed = true;
}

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
