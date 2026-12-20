/** #112 decision 4, texts-v1 §10: `cosmetic_equip` from an equip in «Профіль → Вигляд». */
import { EVENT_PROPS } from '@rollisle/protocol';
import { APPEARANCE_SLOTS, COSMETICS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { equipEvent } from './appearance.ts';

describe('cosmetic_equip event', () => {
  it('every wearable item of the four tabs gives an event the analytics schema takes', () => {
    for (const item of COSMETICS) {
      const slot = APPEARANCE_SLOTS.find((s) => s === item.class);
      if (slot === undefined || slot === 'pawnSet') continue;
      const event = equipEvent(slot, item.id);
      expect(event).not.toBeNull();
      expect(EVENT_PROPS.cosmetic_equip.safeParse(event).success).toBe(true);
    }
  });

  it('names the item by the event slot; none for the standard look or a pawn set', () => {
    expect(equipEvent('pawnColor', 'pawnColor.mint')).toEqual({
      slot: 'color',
      item_id: 'color.mint',
    });
    expect(equipEvent('diceMaterial', 'diceMaterial.river-glass')).toEqual({
      slot: 'dice',
      item_id: 'dice.river-glass',
    });
    expect(equipEvent('frame', 'frame.rope')).toEqual({ slot: 'frame', item_id: 'frame.rope' });
    expect(equipEvent('title', null)).toBeNull();
    expect(equipEvent('pawnSet', 'pawnSet.island-crafts')).toBeNull();
  });
});
