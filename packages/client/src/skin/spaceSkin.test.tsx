/** The «Далека колонія» field (З550): its pack, colours, hub still and symbols are the ones the client shows. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { cellIcon, iconSvg } from '../board/icons.ts';
import { HubStage, hubStill } from '../screens/HubStage.tsx';
import { fieldColors } from '../shop/SkinPreview.tsx';
import { drawable, packUrl } from './roomSkin.ts';

const pack = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      join(process.cwd(), '../skins/packs', packUrl('skin.space').slice(7), 'manifest.json'),
      'utf8',
    ),
  ),
);

describe('«Далека колонія»', () => {
  it('is a field the client draws, from its own finished pack', () => {
    expect(drawable('skin.space')).toBe(true);
    expect(pack.id).toBe('space');
    expect(pack.draft).toBe(false);
    expect(pack.environment?.surround).toBe('sky');
    expect(fieldColors('skin.space').water).toBe(pack.environment?.water);
    expect(fieldColors('skin.space').group('C')).toBe(pack.groups.C.color);
  });

  it('has its own corner, event, group and infrastructure symbols, all of them drawn', () => {
    for (const kind of ['start', 'jail', 'fair', 'goToJail', 'event', 'tax'] as const)
      expect(iconSvg(cellIcon(kind, null, 0, 'space'), 0)).toContain('<path');
    const names = [
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((g) => cellIcon('property', g, 0, 'space')),
      ...[0, 1, 2, 3].map((n) => cellIcon('infra', null, n, 'space')),
    ];
    expect(new Set(names).size).toBe(10);
    for (const name of names) expect(iconSvg(name, 0)).toContain('<path');
    expect(cellIcon('property', 'B', 0, 'island')).toBe('b');
    expect(cellIcon('infra', null, 1, 'island')).toBe('port');
    expect(cellIcon('start', null, 0, 'space')).not.toBe(cellIcon('start', null, 0));
  });

  it('shows its own still on the hub, with ships and rocks instead of boats and clouds', () => {
    const still = hubStill('skin.space');
    expect(still.src).toMatch(/\/space\/[\d.]+\/hub\/still\.webp$/);
    expect(still.water).toBe('var(--hub-water-space)');
    const html = renderToStaticMarkup(<HubStage still={still} />);
    expect(html).toContain('hub-stage sky');
    expect(html).toMatch(/\/space\/[\d.]+\/hub\/near\.webp/);
    expect(html).not.toMatch(/boat\.webp|cloud\.webp/);
    expect(renderToStaticMarkup(<HubStage still={hubStill('skin.island')} />)).toMatch(/boat/);
  });
});
