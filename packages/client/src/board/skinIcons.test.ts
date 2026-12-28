/** З543: a skin's own symbols on the bands of its groups and infrastructure, not only on corners and events. */
import { GROUP_IDS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { cellIcon, iconSvg } from './icons.ts';

const KINDS = ['start', 'event', 'jail', 'fair', 'goToJail'] as const;
const names = (skin?: string): string[] => [
  ...GROUP_IDS.map((g) => cellIcon('property', g, 0, skin)),
  ...[0, 1, 2, 3].map((n) => cellIcon('infra', null, n, skin)),
  ...KINDS.map((k) => cellIcon(k, null, 0, skin)),
];

describe('symbols of the fantasy field', () => {
  it('are its own, all different and drawable', () => {
    const own = names('fantasy');
    expect(new Set(own).size).toBe(own.length);
    own.forEach((name, i) => expect(name).not.toBe(names()[i]));
    for (const name of own) expect(() => iconSvg(name, 0xffffff)).not.toThrow();
  });

  it('leave the groups and infrastructure of the other fields as they were', () => {
    for (const skin of ['ua', 'island'])
      expect(names(skin).slice(0, 10)).toEqual(names().slice(0, 10));
  });
});
