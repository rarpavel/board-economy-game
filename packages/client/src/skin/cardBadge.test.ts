/** Island plan I-M7: the plaza badge of a lasting global event reads the pack's `card.N.badge` (texts-v1 §9.1). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LASTING_CARDS, SkinManifest } from '@rollisle/skins';
import { badgeAnchor } from '../board/plazaBadge.ts';
import { skinCardBadge } from './terms.ts';

function pack(id: string): SkinManifest {
  const url = new URL(`../../../skins/packs/${id}/1.0.0/manifest.json`, import.meta.url);
  return SkinManifest.parse(JSON.parse(readFileSync(fileURLToPath(url), 'utf8')));
}

describe('global event badge', () => {
  it('every lasting card of both packs has a badge in both locales', () => {
    for (const id of ['island', 'ua']) {
      const skin = pack(id);
      for (const card of LASTING_CARDS) {
        expect(skinCardBadge(skin, card, 'uk')).toBeTruthy();
        expect(skinCardBadge(skin, card, 'en')).toBeTruthy();
      }
    }
  });

  it('UK falls back to the card itself; no pack or no badge = null', () => {
    const ua = pack('ua');
    expect(skinCardBadge(ua, 'G2', 'uk')).toBe(
      ua.locales.uk?.['card.G2.badge'] ?? ua.cards['G2']?.badge,
    );
    expect(skinCardBadge(ua, '1', 'uk')).toBeNull();
    expect(skinCardBadge(null, 'G2', 'uk')).toBeNull();
  });

  it('stands down the plaza from its centre, towards the near rim', () => {
    const plaza = [
      { x: 100, y: 60 },
      { x: 140, y: 100 },
      { x: 100, y: 140 },
      { x: 60, y: 100 },
    ];
    const at = badgeAnchor({ x: 100, y: 100 }, plaza);
    expect(at.x).toBe(100);
    expect(at.y).toBeGreaterThan(100);
    expect(at.y).toBeLessThan(140);
  });
});
