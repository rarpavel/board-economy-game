import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unlicensedSounds } from './licenses.ts';

const PACKS = join(import.meta.dirname, '..', 'packs');

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

describe('sound licences (#91 decision 4)', () => {
  it('a sound needs a row with source and licence', () => {
    const md = [
      '| File | Source | Licence |',
      '| --- | --- | --- |',
      '| `assets/sfx/dice.ogg` | Kenney Casino Audio | CC0 |',
      '| assets/sfx/hop.ogg | | |',
    ].join('\n');
    expect(
      unlicensedSounds(['assets/sfx/dice.ogg', 'assets/sfx/hop.ogg', 'assets/a.svg'], md),
    ).toEqual(['assets/sfx/hop.ogg']);
    expect(unlicensedSounds(['assets/sfx/dice.ogg'], null)).toEqual(['assets/sfx/dice.ogg']);
  });

  it('every sound file in packs/ has its LICENSES.md row', () => {
    for (const skin of readdirSync(PACKS)) {
      for (const version of readdirSync(join(PACKS, skin))) {
        const root = join(PACKS, skin, version);
        const md = join(root, 'LICENSES.md');
        const files = filesUnder(root).map((f) => relative(root, f).split('\\').join('/'));
        const text = existsSync(md) ? readFileSync(md, 'utf8') : null;
        expect(unlicensedSounds(files, text), `${skin}/${version}`).toEqual([]);
      }
    }
  });
});
