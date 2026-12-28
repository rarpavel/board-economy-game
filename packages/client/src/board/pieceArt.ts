/**
 * The final clay art of the small things every skin shares or the client draws itself (issues 86, 87, 210, 211): pawns
 * and their base, dice materials, corner signs and the fair in the middle of the base board. Rendered in Blender by
 * tools/skin-art/pieces.py and packed by export_pieces.py into one sheet. Pawns are near-white clay: the board
 * multiplies them by the seat's or the pawn's colour. This file is their names and frames, without PixiJS: the «Скіни»
 * previews use it too. The board loads the textures with `pieces.ts`.
 */
import type { SkinManifest } from '@rollisle/skins';
import fairUrl from './pieces/fair.webp';
import sheet from './pieces/sheet.json';
import sheetUrl from './pieces/sheet.webp';
import { PAWN_SETS } from './pawnShapes.ts';

export type PieceName = keyof typeof sheet.frames;

/** A frame of the sheet: x, y, width and height in its pixels. */
export interface PieceFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export { fairUrl };

export const SHEET = { url: sheetUrl, width: sheet.width, height: sheet.height } as const;

function box([x = 0, y = 0, width = 0, height = 0]: readonly number[]): PieceFrame {
  return { x, y, width, height };
}

function isPiece(name: string): name is PieceName {
  return Object.hasOwn(sheet.frames, name);
}

export const PIECES = Object.keys(sheet.frames).filter(isPiece);

export function pieceFrame(name: PieceName): PieceFrame {
  return box(sheet.frames[name]);
}

const BODIES: Readonly<Record<string, readonly number[]>> = sheet.bodies;

/** The part of a pawn's frame its figure fills, in the frame's own pixels; the whole frame for other pieces. */
export function pieceBody(name: PieceName): PieceFrame {
  const body = BODIES[name];
  return body === undefined ? { ...pieceFrame(name), x: 0, y: 0 } : box(body);
}

/** A pawn's frame in units of the board's pawn scale `s`: 16 × 24, its feet at (8, 20.6) (pieces.py `frame`). */
export const PAWN_FRAME = { width: 16, height: 24, footX: 8, footY: 20.6 } as const;
/** Where a corner sign stands in its frame, and the share of the frame's width its plaque takes. */
export const CORNER_ANCHOR = { x: 0.5, y: 0.758 } as const;
export const CORNER_PLAQUE_SHARE = 9.6 / 11.5;
/** The fair's width in board units, and where the middle of its round table is in the picture. */
export const FAIR = { width: 96, anchorX: 0.5, anchorY: 0.573 } as const;

/** The width of an event or tax cell's picture in board units; it stands in its frame as the corner signs do. */
export const CELL_PIECE = 15.5;
/**
 * How much bigger than their place pawns, corner signs and cell pictures are drawn where a cell step is `stepCss` CSS
 * px at the overview: nothing on a desktop (36 px and more), PIECE_GAIN on an upright phone (28 px and less), where a pawn was
 * 13 px wide and a sign's figure could not be told.
 */
export const PIECE_GAIN = 1.3;
export function pieceGain(stepCss: number): number {
  if (!(stepCss > 0)) return 1;
  return 1 + (PIECE_GAIN - 1) * Math.min(1, Math.max(0, (36 - stepCss) / 8));
}

/** Figures of each set by item id, in the order of `PAWN_SETS` (meta-game §3). */
const SET_PIECES: Readonly<Record<string, readonly PieceName[]>> = {
  'pawnSet.island-crafts': [
    'pawns-jug',
    'pawns-lantern',
    'pawns-windmill',
    'pawns-turtle',
    'pawns-basket',
  ],
  'pawnSet.towers-and-lights': [
    'pawns-lighthouse',
    'pawns-water-tower',
    'pawns-bell-tower',
    'pawns-mill',
    'pawns-observatory',
  ],
};

/** The figure of `player` (1–5) in the set `id`; the base pawn without a set or for one this bundle does not know. */
export function pawnPiece(id: string | null, player: number): PieceName {
  const set = id === null || PAWN_SETS[id] === undefined ? undefined : SET_PIECES[id];
  return set?.[(Math.max(1, player) - 1) % set.length] ?? 'pawns-pawn';
}

/** The die of a material by its face token (`looks.ts`). */
export function diePiece(faceToken: string): PieceName {
  const name = `dice-${faceToken.replace(/^cosmetic-dice-/, '')}`;
  return isPiece(name) ? name : 'dice-base';
}

/** The picture of a skin's event or tax cells; null for other cells and for a skin without its own. */
export function cellPiece(skin: string, kind: string): PieceName | null {
  const name = `cells-${skin}-${kind}`;
  return isPiece(name) ? name : null;
}

/** The corner sign of a skin; null for a cell that is not a corner or a skin without its own signs. */
export function cornerPiece(skin: string, kind: string): PieceName | null {
  const name = `corners-${skin}-${kind}`;
  return isPiece(name) ? name : null;
}

const SIGN_KINDS: ReadonlySet<string> = new Set([
  'start',
  'jail',
  'fair',
  'goToJail',
  'event',
  'tax',
]);

/**
 * The picture a pack brings for its own corner, event or tax cell: `cells[index].asset`, in the frame of the sheet's
 * signs. Null for other cells and where the pack holds a placeholder; the client's sheet or the vector icon stands
 * there. New skins carry their signs in the pack, so the client's bundle does not grow with every skin.
 */
export function packSign(
  skin: Pick<SkinManifest, 'cells'>,
  index: number,
  kind: string,
): string | null {
  if (!SIGN_KINDS.has(kind)) return null;
  const asset = skin.cells[String(index)]?.asset;
  return asset === undefined || asset.startsWith('placeholder/') ? null : asset;
}
