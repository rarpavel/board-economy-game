/**
 * Round-2 audit H7 (u2 H3, u4 H3): who sits at a seat, in words. The room names the human seats to their members
 * (`players`, issue 110 decision 9) and says which seats a bot plays (`presence`, #67); every line about a seat (chip,
 * journal, toasts, cards, podium) takes the name from here instead of the bare seat number.
 * - a human the room named: the nick (without the friend tag: that one is on the player card);
 * - a bot from the lobby: «Бот N» (`ui.player.bot`);
 * - a 13–17 player (no nick, D191), a seat the room has not named yet, or a spectator's view: «Гравець N».
 * A substitute keeps the person's nick: the seat is still theirs (#67).
 * Round-3 audit u4 M2: the viewer's own seat shows the viewer's own nick (`own`) where the room named it to nobody
 * (D191 hides a 13–17 nick from the others; the player who chose it still sees it).
 */
import { createContext, useContext } from 'react';
import type { ServerMessage } from '@rollisle/protocol';
import { playerOfSeat } from '../board/model.ts';
import type { Translate } from '../i18n/i18n.ts';
import type { SeatPresence } from './presence.ts';

export type SeatNamer = (seat: number) => string;

type Named = Extract<ServerMessage, { type: 'players' }>['seats'][number];
/** The names alone matter here: a friend who watches is told no user ids (`watchSeats`, З930). */
type Players = readonly (Pick<Named, 'seat' | 'nick'> & Partial<Named>)[];
type SeatSlots = Extract<ServerMessage, { type: 'seatSlots' }>['seats'];

/** The seat number alone: the fallback before a match screen provides names (and in unit tests). */
export const seatNumber: SeatNamer = (seat) => String(playerOfSeat(seat));

export function seatNamer(
  players: Players,
  presence: ReadonlyMap<number, SeatPresence>,
  t: Translate,
  own: { readonly seat: number; readonly nick: string } | null = null,
  seatSlots: SeatSlots = [],
): SeatNamer {
  const nicks = new Map<number, string | null>(players.map((p) => [p.seat, p.nick]));
  // Scenario audit r2 group 5 H-1 (spec §25 З109): a person without a nick keeps the waiting room's «Гравець N»
  // (slot + 1, as WaitingRoom numbers it); the turn order reshuffles the seats at the start.
  const slots = new Map<number, number>(seatSlots.map((x) => [x.seat, x.slot]));
  return (seat) => {
    const n = String(playerOfSeat(seat));
    const nick = nicks.get(seat) ?? (seat === own?.seat ? own.nick : null);
    if (nick != null) return nick;
    if (presence.get(seat)?.control === 'bot') return t('ui.player.bot', { n });
    const slot = slots.get(seat);
    return t('ui.react.player', { nick: slot === undefined ? n : String(slot + 1) });
  };
}

const SeatNamesContext = createContext<SeatNamer>(seatNumber);

export const SeatNamesProvider = SeatNamesContext.Provider;

/** The match screen's names of the seats; the seat number outside one. */
export function useSeatName(): SeatNamer {
  return useContext(SeatNamesContext);
}
