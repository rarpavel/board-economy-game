/**
 * Issue 112 decision 5 (D182): the pawn colour and dice material a player wears, as design tokens. The pawn colour
 * paints only the figure; the base keeps the seat's colour, so the owner reads by seat (D170). Dice take the material
 * of the player who rolls. Absent or unknown ids give the base look (the player's colour, the card-white die).
 */
import type { Appearance } from '@rollisle/protocol';
import { PAWN_SETS } from './pawnShapes.ts';

/** The token of a pawn colour item (`pawnColor.mint` → `cosmetic-pawn-mint`); null = the base look. */
export function pawnToken(id: string | undefined): string | null {
  const slug = id?.startsWith('pawnColor.') === true ? id.slice('pawnColor.'.length) : null;
  return slug === null ? null : `cosmetic-pawn-${slug}`;
}

export interface DiceLook {
  readonly face: string;
  readonly pip: string;
}

export const BASE_DICE: DiceLook = { face: 'cream-hi', pip: 'graphite' };

/** The face and pip tokens of a dice material item; the base die for none or the base material. */
export function diceLook(id: string | undefined): DiceLook {
  const slug = id?.startsWith('diceMaterial.') === true ? id.slice('diceMaterial.'.length) : 'base';
  return slug === 'base'
    ? BASE_DICE
    : { face: `cosmetic-dice-${slug}`, pip: `cosmetic-dice-${slug}-pip` };
}

/** What the board needs of each player (1–5): the figure token, the pawn set and the dice. */
export interface BoardLook {
  readonly pawn: string | null;
  /** A pawn set this bundle draws (`pawnShapes.ts`); null = the base pawn. */
  readonly pawnSet: string | null;
  readonly dice: DiceLook;
}

/** Board looks by player number from the room's appearance by seat; only seats that wear something are listed. */
export function boardLooks(
  bySeat: ReadonlyMap<number, Appearance>,
  playerOf: (seat: number) => number,
  known: (token: string) => boolean,
): ReadonlyMap<number, BoardLook> {
  const out = new Map<number, BoardLook>();
  for (const [seat, worn] of bySeat) {
    const pawn = pawnToken(worn.pawnColor);
    const dice = diceLook(worn.diceMaterial);
    // A newer item this bundle has no token for shows as the base look rather than failing to draw.
    const set = worn.pawnSet;
    const look = {
      pawn: pawn !== null && known(pawn) ? pawn : null,
      pawnSet: set !== undefined && PAWN_SETS[set] !== undefined ? set : null,
      dice: known(dice.face) && known(dice.pip) ? dice : BASE_DICE,
    };
    if (look.pawn !== null || look.pawnSet !== null || look.dice !== BASE_DICE)
      out.set(playerOf(seat), look);
  }
  return out;
}
