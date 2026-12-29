/** The hub's still of the field «Мерехтливий острів» (З541): its own picture and water, in the shape the hub's mask fits. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { packUrl } from '../skin/roomSkin.ts';
import { fieldColors } from '../shop/SkinPreview.tsx';
import { hubStill } from './HubStage.tsx';

const json = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as unknown;

describe('the fantasy field in the hub and «Скіни»', () => {
  it('has a still of its own on its own water', () => {
    expect(hubStill('skin.fantasy').src).toMatch(/\/fantasy\/[\d.]+\/hub\/still\.webp$/);
    expect(hubStill('skin.fantasy').water).toBe('var(--hub-water-fantasy)');
  });

  it('has the frame of the other stills', () => {
    const size = (skin: string): [number, number] => {
      const b = readFileSync(
        new URL(
          `../../../skins/packs/${packUrl(skin).replace('/skins/', '')}assets/hub/still.webp`,
          import.meta.url,
        ),
      );
      expect(b.toString('latin1', 12, 16)).toBe('VP8 ');
      return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    };
    expect(size('skin.fantasy')).toEqual(size('skin.island'));
  });

  it('previews the colours of the pack the client loads', () => {
    const pack = json(
      `../../../skins/packs/${packUrl('skin.fantasy').replace('/skins/', '')}manifest.json`,
    ) as { environment: { water: string }; groups: Record<string, { color: string }> };
    expect(fieldColors('skin.fantasy').water).toBe(pack.environment.water);
    expect(fieldColors('skin.fantasy').group('F')).toBe(pack.groups['F']?.color);
  });
});
