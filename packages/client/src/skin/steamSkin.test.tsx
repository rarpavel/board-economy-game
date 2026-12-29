/** The «Мідна гавань» field (З620): its pack, colours, hub still, symbols and music are the ones the client uses. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { SCORED_SKINS } from '../audio/score/index.ts';
import { cellIcon, iconSvg } from '../board/icons.ts';
import { closestPair, SEPARATION, separated } from '../board/tileColors.ts';
import { HubStage, hubStill } from '../screens/HubStage.tsx';
import { fieldColors } from '../shop/SkinPreview.tsx';
import { drawable, packUrl } from './roomSkin.ts';

const pack = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      join(process.cwd(), '../skins/packs', packUrl('skin.steam').slice(7), 'manifest.json'),
      'utf8',
    ),
  ),
);
const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

describe('«Мідна гавань»', () => {
  it('is a field the client draws, from its own finished pack, with its own music', () => {
    expect(drawable('skin.steam')).toBe(true);
    expect(pack.id).toBe('steam');
    expect(pack.draft).toBe(false);
    expect(fieldColors('skin.steam').water).toBe(pack.environment?.water);
    for (const g of GROUPS) expect(fieldColors('skin.steam').group(g)).toBe(pack.groups[g].color);
    expect(SCORED_SKINS).toContain('skin.steam');
  });

  it('keeps the six group bands apart, also without full colour vision', () => {
    const colors = GROUPS.map((g) => Number.parseInt(pack.groups[g].color.slice(1), 16));
    expect(closestPair(separated(colors)).de).toBeGreaterThanOrEqual(SEPARATION);
  });

  it('has its own symbol for every group, infrastructure and corner, all of them drawn', () => {
    const names = [
      ...GROUPS.map((g) => cellIcon('property', g, 0, 'steam')),
      ...[0, 1, 2, 3].map((n) => cellIcon('infra', null, n, 'steam')),
      ...(['start', 'jail', 'fair', 'goToJail', 'event'] as const).map((k) =>
        cellIcon(k, null, 0, 'steam'),
      ),
    ];
    expect(new Set(names).size).toBe(15);
    for (const name of names) expect(iconSvg(name, 0)).toMatch(/<(path|circle|rect)/);
  });

  it('shows its own still on the hub, on its own water', () => {
    const still = hubStill('skin.steam');
    expect(still.src).toMatch(/\/steam\/[\d.]+\/hub\/still\.webp$/);
    expect(still.water).toBe('var(--hub-water-steam)');
    expect(renderToStaticMarkup(<HubStage still={still} />)).toMatch(/boat/);
  });
});
