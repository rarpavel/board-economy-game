import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUP_IDS } from '@rollisle/skins';
import { colorNumber } from '../design/tokens.ts';
import { closestPair, fromLab, SEPARATION, separated, toLab } from './tileColors.ts';

const tokens = GROUP_IDS.map((g) => colorNumber(`group-${g.toLowerCase()}`));
const islandPack = JSON.parse(
  readFileSync(new URL('../../../skins/packs/island/1.1.0/manifest.json', import.meta.url), 'utf8'),
) as { groups: Record<string, { color: string }> };
const island = GROUP_IDS.map((g) =>
  Number.parseInt((islandPack.groups[g]?.color ?? '#000000').slice(1), 16),
);

describe('group colours for colour-blind players (island audit C2)', () => {
  it('round-trips sRGB through L*a*b*', () => {
    for (const c of [...tokens, ...island]) expect(fromLab(toLab(c))).toBe(c);
  });

  it.each([
    ['base board tokens', tokens],
    ['island pack 1.1.0', island],
  ])('%s: close pairs before, every pair apart after', (_, colors) => {
    expect(closestPair(colors).de).toBeLessThan(10);
    expect(closestPair(separated(colors)).de).toBeGreaterThanOrEqual(SEPARATION);
  });

  it('moves lightness only: hue stays, lightness stays in range', () => {
    for (const colors of [tokens, island]) {
      separated(colors).forEach((c, k) => {
        const [l, a, b] = toLab(c);
        const [, a0, b0] = toLab(colors[k] as number);
        expect(l).toBeGreaterThanOrEqual(27);
        expect(l).toBeLessThanOrEqual(59);
        expect(Math.abs(Math.atan2(b, a) - Math.atan2(b0, a0))).toBeLessThan(0.15);
      });
    }
  });

  it('leaves colours that are already apart as they are', () => {
    const apart = [0x202020, 0x707070, 0xc0c0c0];
    expect(separated(apart)).toEqual(apart);
  });
});
