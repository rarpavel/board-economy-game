import { describe, expect, it } from 'vitest';
import { EVENT_PROPS } from './analytics.ts';

describe('catalogue ids in shop events', () => {
  it('take the camelCase classes of the cosmetics catalogue', () => {
    for (const sku of ['skin.ua', 'pawnSet.island-crafts', 'diceMaterial.oak'])
      expect(
        EVENT_PROPS.store_view.safeParse({ sku, store: 'web', price_tier: 't1' }).success,
        sku,
      ).toBe(true);
  });

  it('still refuse a nick, an email or a bare word', () => {
    for (const sku of ['Olya.x', 'olya@example.com', 'pawnSet', 'pawnSet.Oak'])
      expect(
        EVENT_PROPS.store_view.safeParse({ sku, store: 'web', price_tier: 't1' }).success,
        sku,
      ).toBe(false);
  });
});
