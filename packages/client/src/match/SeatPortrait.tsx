/**
 * Round-3 audit u1 M5 (u4 L7, u2 L11): the seat's face outside the HUD (auction, event and choice cards, the podium)
 * is the role's character from the pack, as on the HUD avatars (round-2 H7), instead of a ring with the seat number.
 * The number stays until a role is picked or the portrait loads.
 */
import { createContext, useContext } from 'react';
import { playerOfSeat } from '../board/model.ts';
import { useSkinArtUrl } from '../skin/SkinArt.tsx';
import { Portrait } from '../ui/hud/index.ts';
import type { PortraitSize } from '../ui/hud/Portrait.tsx';
import { useSeatColour } from './seatColours.ts';

/** The pack image id of a seat's portrait; undefined without a role or a loaded pack. */
export type SeatPortraitId = (seat: number) => string | undefined;

const SeatPortraitsContext = createContext<SeatPortraitId>(() => undefined);

export const SeatPortraitsProvider = SeatPortraitsContext.Provider;

export function SeatPortrait({ seat, size }: { seat: number; size?: PortraitSize }) {
  const src = useSkinArtUrl(useContext(SeatPortraitsContext)(seat));
  const colour = useSeatColour()(seat);
  return (
    <Portrait
      player={colour}
      initials={String(playerOfSeat(seat))}
      src={src}
      {...(size === undefined ? {} : { size })}
    />
  );
}
