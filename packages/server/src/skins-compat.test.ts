/**
 * #77 decision 2: every skin pack matches the core ruleset. `skins` imports nothing, so the cross-check with the
 * engine lives here (engine-draft §8: 32 cells, the deck ids, no extra keys).
 */
import { fileURLToPath } from 'node:url';
import { CORE_CONFIG_VERSION, createRulesetConfig } from '@rollisle/engine';
import { CARD_IDS, CELL_COUNT, GROUP_IDS, ROLE_IDS, SkinManifest } from '@rollisle/skins';
import { listPacks, readPack } from '@rollisle/skins/pack';
import { describe, expect, it } from 'vitest';

const PACKS = fileURLToPath(new URL('../../skins/packs', import.meta.url));
const core = createRulesetConfig(40, 4);
const sorted = (xs: Iterable<string>): string[] => [...xs].sort();
/** The deck holds the personal and the global cards; the mini deck repeats the global ids. */
const cardIds = sorted(new Set([...core.deck.map((c) => String(c.id)), ...core.globalMiniDeck]));

describe('skin packs against the core (#77, engine-draft §8)', () => {
  it('the skin constants are the core shape', () => {
    expect(CELL_COUNT).toBe(core.board.length);
    expect(sorted(GROUP_IDS)).toEqual(sorted(Object.keys(core.groups)));
    expect(sorted(ROLE_IDS)).toEqual(sorted(Object.keys(core.roles)));
    expect(sorted(CARD_IDS)).toEqual(cardIds);
  });

  it.each(listPacks(PACKS))('%s: cells, groups, cards, roles and ruleset match', (dir) => {
    const m = SkinManifest.parse(readPack(dir).manifest);
    expect(sorted(Object.keys(m.cells))).toEqual(sorted(core.board.map((_, i) => String(i))));
    expect(sorted(Object.keys(m.groups))).toEqual(sorted(Object.keys(core.groups)));
    expect(sorted(Object.keys(m.roles))).toEqual(sorted(Object.keys(core.roles)));
    expect(sorted(Object.keys(m.cards))).toEqual(cardIds);
    expect(m.coreRuleset.match(/^core-v(\d+)$/)?.[1]).toBe(
      CORE_CONFIG_VERSION.match(/^core-v(\d+)$/)?.[1],
    );
    // Property cells carry their group's building art; the others a placeholder or their own.
    core.board.forEach((d, i) => {
      const cell = m.cells[String(i) as keyof typeof m.cells];
      if (d.kind === 'property') expect(cell?.upgradeAssets, `cell ${i}`).toHaveLength(3);
    });
  });
});
