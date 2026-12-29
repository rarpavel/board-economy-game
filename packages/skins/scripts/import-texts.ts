/**
 * Writes a skin's texts from the product docs into a pack's manifest (issue 84 decision 2, issue 117 decision 1):
 * `node scripts/import-texts.ts [ua|island|space|steam|reef] <version>` (the skin defaults to `ua`); `--check` only lists the differences
 * and exits 1 when there are any. A published version must not change (the publish step refuses it), so a docs rename
 * is imported into a new version.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SkinManifest } from '../src/manifest.ts';
import { parseIslandTexts, parseSkinDoc } from '../src/texts/island.ts';
import {
  applyTexts,
  deckMismatches,
  parseUkraineTexts,
  textDifferences,
  type SkinTexts,
} from '../src/texts/ukraine.ts';
import { readTexts } from '../../../scripts/texts-doc.mjs';

/** Skins whose texts live in one document of their own. */
const SKIN_DOCS: Readonly<Record<string, string>> = {
  space: 'space-skin.md',
  steam: 'steam-skin.md',
  reef: 'reef-skin.md',
};

const args = process.argv.slice(2);
const check = args.includes('--check');
const positional = args.filter((a) => !a.startsWith('--'));
const named = ['ua', 'island', ...Object.keys(SKIN_DOCS)].includes(positional[0] ?? '');
const skin = (named ? positional.shift() : undefined) ?? 'ua';
const version = positional[0];
if (version === undefined) {
  console.error(
    'usage: node scripts/import-texts.ts [ua|island|space|steam|reef] <version> [--check]',
  );
  process.exit(1);
}
const root = join(import.meta.dirname, '..', '..', '..');
const docs = join(root, 'docs', 'product');
const textsMd = readTexts();
let texts: SkinTexts;
const doc = SKIN_DOCS[skin];
if (doc !== undefined) {
  texts = parseSkinDoc(readFileSync(join(docs, doc), 'utf8'));
} else if (skin === 'island') {
  texts = parseIslandTexts(readFileSync(join(docs, 'neutral-skin.md'), 'utf8'), textsMd);
} else {
  texts = parseUkraineTexts(textsMd);
  const offDeck = deckMismatches(texts, readFileSync(join(docs, 'event-deck.md'), 'utf8'));
  if (offDeck.length > 0) {
    console.error(`card texts differ from event-deck.md: ${offDeck.join(', ')}`);
    process.exit(1);
  }
}
const file = join(import.meta.dirname, '..', 'packs', skin, version, 'manifest.json');
const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
const differences = textDifferences(manifest, texts);
for (const d of differences) console.log(d);
if (differences.length === 0) console.log(`${skin}/${version}: texts match the docs`);
else if (check) process.exit(1);
else {
  applyTexts(manifest, texts);
  SkinManifest.parse(manifest);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${skin}/${version}: ${differences.length} texts written`);
}
