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
  'sfx.auction.sold',
  'sfx.trade.in',
  'sfx.timer.warn',
  'sfx.bankrupt',
  'sfx.win',
  'sfx.lose',
]);

/** Effects that duck the music by 6 dB for 400 ms (#91 decision 8). */
export const DUCKING: ReadonlySet<SfxId> = new Set<SfxId>(['sfx.win', 'sfx.bankrupt', 'sfx.group']);

/** Sounds that make way first when the voice cap is reached. */
export const DROPPABLE: ReadonlySet<SfxId> = new Set<SfxId>(['sfx.hop']);
