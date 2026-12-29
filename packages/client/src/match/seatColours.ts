/**
 * Postponed M C01 (spec §25 З570): a person keeps the waiting room's colour and flag in the match. The turn order
 * reshuffles the seats at the start, so the colour cannot follow the seat; the room names each human seat's
 * waiting-room slot (`seatSlots`, З109). Bots take the colours that are left, in seat order. A spectator is told no
 * slots and sees the colours by seat.
 */
import { createContext, useContext } from 'react';
import { playerOfSeat } from '../board/model.ts';

export type SeatSlots = readonly { readonly seat: number; readonly slot: number }[];

/** The colour and flag number (1–5, design tokens `player-N`) of a seat. */
export type SeatColour = (seat: number) => number;

export function seatColours(seatCount: number, seatSlots: SeatSlots): SeatColour {
  if (seatSlots.length === 0) return playerOfSeat;
  const colours = new Map<number, number>(seatSlots.map((x) => [x.seat, x.slot + 1]));
  const used = new Set(colours.values());
  let next = 1;
  for (let seat = 0; seat < seatCount; seat++) {
    if (colours.has(seat)) continue;
    while (used.has(next)) next++;
    used.add(next);
    colours.set(seat, next);
  }
  return (seat) => colours.get(seat) ?? playerOfSeat(seat);
}

const SeatColoursContext = createContext<SeatColour>(playerOfSeat);

export const SeatColoursProvider = SeatColoursContext.Provider;

/** The colours of the seats in the match screen or a past match (З751); by seat outside them. */
export function useSeatColour(): SeatColour {
  return useContext(SeatColoursContext);
}
