/**
 * Which character each expert bot of a match gets (spec §25 З901, D1161): every character once before any repeats, so
 * a table never has only one. Taken from the match id, so a restored match (#64) deals the same ones without storing
 * them; the id is random already, and a character decides no dice and no cards.
 */
import type { SeatId } from '@rollisle/engine';
import { BOT_STYLES } from './config.ts';
import type { BotStyle } from './types.ts';

/** `bots`: the seats that started as bots, also those a friend has taken since, or the rest would change places. */
export function dealStyles(
  matchId: string,
  bots: readonly SeatId[],
): ReadonlyMap<SeatId, BotStyle> {
  // FNV-1a over the id, 32-bit integers.
  let h = 0x811c9dc5;
  for (let i = 0; i < matchId.length; i++) h = Math.imul(h ^ matchId.charCodeAt(i), 0x01000193);
  let n = h >>> 0;
  const left = [...BOT_STYLES];
  const order: BotStyle[] = [];
  while (left.length > 0) {
    order.push(...left.splice(n % left.length, 1));
    n = Math.floor(n / BOT_STYLES.length);
  }
  const out = new Map<SeatId, BotStyle>();
  bots.forEach((seat, i) => {
    const style = order[i % order.length];
    if (style !== undefined) out.set(seat, style);
  });
  return out;
}
