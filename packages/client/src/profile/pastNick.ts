/** Spec §25 З750: what a past match calls its seats: «Ти», «Бот N», the nick of then, or «Гравець N» without one. */
import { playerOfSeat } from '../board/model.ts';
import type { Translate } from '../i18n/i18n.ts';
import type { PastMatch } from '../net/pastMatch.ts';

export function pastNick(match: PastMatch, t: Translate): (seat: number) => string {
  return (seat) => {
    const s = match.seats.find((x) => x.seat === seat);
    const n = String(playerOfSeat(seat));
    if (s?.who === 'you') return t('ui.hud.you');
    if (s?.who === 'bot') return t('ui.player.bot', { n });
    return s?.nick ?? t('ui.react.player', { nick: n });
  };
}
