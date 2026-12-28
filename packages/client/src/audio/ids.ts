/**
 * Sound effect ids (#91 decision 3): each is a skin asset id `sfx.*`; the client synthesizes a default for any id a
 * skin pack lacks (synth.ts), so the match has sound before any file exists.
 */
export const SFX_IDS = [
  'sfx.dice',
  'sfx.double',
  'sfx.hop',
  'sfx.buy',
  'sfx.coins.small',
  'sfx.coins.big',
  'sfx.build.1',
  'sfx.build.2',
  'sfx.build.3',
  'sfx.group',
  'sfx.card',
  'sfx.global',
  'sfx.auction.tick',
  'sfx.auction.bid',
  'sfx.auction.sold',
  'sfx.trade.in',
  'sfx.timer.warn',
  'sfx.bankrupt',
  'sfx.win',
  'sfx.lose',
  'sfx.ui.tap',
  'sfx.ui.confirm',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

/** «Без анімацій» plays only these: cues about the state, not about motion (#91 decision 7). */
export const STATE_CUES: ReadonlySet<SfxId> = new Set<SfxId>([
  'sfx.buy',
  'sfx.coins.small',
  'sfx.coins.big',
  'sfx.build.1',
  'sfx.build.2',
  'sfx.build.3',
  'sfx.group',
  'sfx.card',
  'sfx.global',
  // Sound audit r2 M5 (D400): the auction's countdown and its bids are its state: heard in «Без анімацій», whole in «Швидкі».
  'sfx.auction.tick',
  'sfx.auction.bid',
  'sfx.auction.sold',
  'sfx.trade.in',
  'sfx.timer.warn',
  'sfx.bankrupt',
  'sfx.win',
  'sfx.lose',
]);

/** Effects that duck the music by 6 dB for 400 ms (#91 decision 8). */
export const DUCKING: ReadonlySet<SfxId> = new Set<SfxId>(['sfx.win', 'sfx.bankrupt', 'sfx.group']);

/**
 * Cues the player must not miss: the soundtrack steps back under them by 12 dB (soundtrack.ts `hush`, spec §25 З581),
 * the sea stays as it is.
 */
export const HUSHING: ReadonlySet<AnySfxId> = new Set<AnySfxId>([
  'sfx.island.turn',
  'sfx.timer.warn',
  'sfx.island.timer.last',
  'sfx.auction.tick',
  'sfx.island.auction',
  'sfx.trade.in',
  'sfx.win',
  'sfx.lose',
  'sfx.bankrupt',
]);

/**
 * Island plan I-M8 (island audit 3 H6): sounds of the island itself, synthesized in code like the kit's until packs
 * ship samples (with redesign G6). Kept apart from SFX_IDS, the skin's effect table of #91: a landing, coins paid to
 * the viewer (higher, with a bell) and by the viewer (lower, shorter), and the sea under a match on the music bus.
 * Sound audit D316: «Твій хід» (a rising two-note bell) and the last two seconds of the viewer's own timer (a tone above
 * `sfx.timer.warn`, so the warning climbs). Sound audit M5 (D318): moments that had no sound of their own: a trade of
 * mine done or turned down, my debt, «Затримка», the last round, outbid at an auction, an auction I won, and a friend
 * who comes into the waiting room. Sound audit r2 M4 (D398): an auction opened that the viewer can bid in.
 */
export const ISLAND_SFX_IDS = [
  'sfx.island.land',
  'sfx.island.coins.in',
  'sfx.island.coins.out',
  'sfx.island.sea',
  'sfx.island.turn',
  'sfx.island.timer.last',
  'sfx.island.trade.done',
  'sfx.island.trade.no',
  'sfx.island.debt',
  'sfx.island.jail',
  'sfx.island.lastround',
  'sfx.island.outbid',
  'sfx.island.won',
  'sfx.island.join',
  'sfx.island.auction',
] as const;

export type IslandSfxId = (typeof ISLAND_SFX_IDS)[number];
export type AnySfxId = SfxId | IslandSfxId;

/**
 * State cues among the island's sounds: money is state, so «Без анімацій» keeps them; so are the start of the viewer's
 * turn and the last two seconds of the viewer's timer (sound audit H1, H2; D316).
 */
export const ISLAND_STATE_CUES: ReadonlySet<IslandSfxId> = new Set<IslandSfxId>([
  'sfx.island.coins.in',
  'sfx.island.coins.out',
  'sfx.island.turn',
  'sfx.island.timer.last',
  'sfx.island.trade.done',
  'sfx.island.trade.no',
  'sfx.island.debt',
  'sfx.island.jail',
  'sfx.island.lastround',
  'sfx.island.outbid',
  'sfx.island.won',
  'sfx.island.join',
  'sfx.island.auction',
]);

/** True for a cue about the state (#91 decision 7), of the kit or of the island. */
export function isStateCue(id: AnySfxId): boolean {
  return (
    (STATE_CUES as ReadonlySet<string>).has(id) ||
    (ISLAND_STATE_CUES as ReadonlySet<string>).has(id)
  );
}

/** Sounds that make way first when the voice cap is reached. */
export const DROPPABLE: ReadonlySet<AnySfxId> = new Set<AnySfxId>(['sfx.hop', 'sfx.island.land']);
