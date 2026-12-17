import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assetProblems, manifestErrors, SkinManifest } from './manifest.ts';
import { listPacks, readPack } from './pack.ts';

const PACKS = fileURLToPath(new URL('../packs', import.meta.url));
const ua = readPack(fileURLToPath(new URL('../packs/ua/0.1.0', import.meta.url)));
const valid = ua.manifest as Record<string, unknown>;
/** A copy of the valid manifest with `value` at `path` (undefined deletes). */
function edit(path: readonly string[], value: unknown): unknown {
  const m = structuredClone(valid);
  let o = m;
  for (const k of path.slice(0, -1)) o = (o[k] ?? (o[k] = {})) as Record<string, unknown>;
  const last = path.at(-1) ?? '';
  // JSON drops undefined: the key is gone, as a missing field would be.
  o[last] = value;
  return JSON.parse(JSON.stringify(m)) as unknown;
}

describe('SkinManifest (engine-draft §8, #77)', () => {
  it('every pack in packs/ passes the schema and the asset check', () => {
    const packs = listPacks(PACKS);
    expect(packs.length).toBeGreaterThan(0);
    for (const dir of packs) {
      const p = readPack(dir);
      expect(manifestErrors(p.manifest), dir).toEqual([]);
      expect(assetProblems(SkinManifest.parse(p.manifest), p.files), dir).toEqual([]);
    }
  });

  it.each([
    ['missing cell', ['cells', '31'], undefined, 'cells.31'],
    ['extra key', ['cells', '5', 'price'], 200, 'cells.5'],
    ['short name of 15', ['cells', '1', 'shortName'], 'х'.repeat(15), 'cells.1.shortName'],
    ['unknown locale', ['locales', 'de'], {}, 'locales'],
    ['unknown text key', ['locales', 'en', 'cell.99'], 'x', 'locales.en.cell.99'],
    ['bad colour', ['groups', 'A', 'color'], 'red', 'groups.A.color'],
    ['asset not webp/svg', ['cards', '1', 'art'], 'cards/1.png', 'cards.1.art'],
    ['choice card without options', ['cards', '2', 'opt2'], undefined, 'cards.2'],
    ['lasting card without badge', ['cards', 'G1', 'badge'], undefined, 'cards.G1.badge'],
    ['corner term differs', ['terms', 'term.jail'], 'Інше', 'terms.term.jail'],
    ['missing term', ['terms', 'term.deck'], undefined, 'terms.term.deck'],
    ['numbers in a skin', ['balance'], {}, ''],
  ] as const)('%s fails with a readable path', (_, path, value, where) => {
    const errors = manifestErrors(edit(path, value));
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.startsWith(where))).toBe(true);
  });

  it('a release pack needs every translation and checked names', () => {
    const release = edit(['draft'], false) as Record<string, unknown>;
    expect(manifestErrors(release).some((e) => e.startsWith('cells.1.nameCheck'))).toBe(true);
    release['locales'] = { en: {} };
    expect(manifestErrors(release).some((e) => e.startsWith('locales.en.cell.1:'))).toBe(true);
  });

  it('asset check: missing, unreferenced and wrong-type files', () => {
    const m = SkinManifest.parse(valid);
    const files = ua.files.filter((f) => f !== 'placeholder/placeholder.svg');
    expect(assetProblems(m, files)).toContain('missing asset placeholder/placeholder.svg');
    expect(assetProblems(m, [...ua.files, 'extra.svg'])).toContain('unreferenced asset extra.svg');
    expect(assetProblems(m, [...ua.files, 'art.psd'])).toContain('not WebP or SVG: art.psd');
  });
});
