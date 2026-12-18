/**
 * Writes the texts of the «Україна» skin from the product docs into a pack's manifest (issue 84 decision 2):
 * `node scripts/import-texts.ts <version>`; `--check` only lists the differences and exits 1 when there are any.
 * A published version must not change (the publish step refuses it), so a docs rename is imported into a new version.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SkinManifest } from '../src/manifest.ts';
import {
  applyTexts,
  deckMismatches,
  parseUkraineTexts,
  textDifferences,
} from '../src/texts/ukraine.ts';

const args = process.argv.slice(2);
const check = args.includes('--check');
const version = args.find((a) => !a.startsWith('--'));
if (version === undefined) {
  console.error('usage: node scripts/import-texts.ts <version> [--check]');
  process.exit(1);
}
const root = join(import.meta.dirname, '..', '..', '..');
const docs = join(root, 'docs', 'product');
const texts = parseUkraineTexts(readFileSync(join(docs, 'texts-v1.md'), 'utf8'));
const offDeck = deckMismatches(texts, readFileSync(join(docs, 'event-deck.md'), 'utf8'));
if (offDeck.length > 0) {
  console.error(`card texts differ from event-deck.md: ${offDeck.join(', ')}`);
  process.exit(1);
}
const file = join(import.meta.dirname, '..', 'packs', 'ua', version, 'manifest.json');
const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
const differences = textDifferences(manifest, texts);
for (const d of differences) console.log(d);
if (differences.length === 0) console.log(`ua/${version}: texts match the docs`);
else if (check) process.exit(1);
else {
  applyTexts(manifest, texts);
  SkinManifest.parse(manifest);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`ua/${version}: ${differences.length} texts written`);
}
