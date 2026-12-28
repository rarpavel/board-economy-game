/**
 * Textures of the clay pictures (`pieceArt.ts`) for the board. Until they load, or if they do not, the board keeps its
 * vector shapes (`pawnShapes.ts`, `drawPlaque`, `drawPlaza`).
 */
import { Assets, type Graphics, Rectangle, Texture } from 'pixi.js';
import { preferPageDecodeOnWebKit } from '../skin/loadSkin.ts';
import { clayEdge } from './atmosphere.ts';
import { fairUrl, PAWN_FRAME, type PieceName, pieceBody, pieceFrame, SHEET } from './pieceArt.ts';

export interface Pieces {
  /** A piece's picture; a pawn's without the empty margins of its frame (`pieceBody`). */
  readonly texture: (name: PieceName) => Texture;
  readonly fair: Texture;
}

let loading: Promise<Pieces | null> | null = null;

/** The pictures, loaded once for every board of the page; null when they cannot load (the next board tries again). */
export function loadPieces(): Promise<Pieces | null> {
  preferPageDecodeOnWebKit();
  // Mipmaps as for the pack's atlases (skin/loadSkin.ts): a pawn on a phone is a fraction of its picture.
  const load = (src: string): Promise<Texture> =>
    Assets.load<Texture>({
      src,
      parser: 'texture',
      data: { autoGenerateMipmaps: true, mipmapFilter: 'nearest' },
    });
  loading ??= Promise.all([load(SHEET.url), load(fairUrl)]).then(
    ([whole, fair]) => {
      const cut = new Map<PieceName, Texture>();
      const texture = (name: PieceName): Texture => {
        let t = cut.get(name);
        if (t === undefined) {
          const [f, b] = [pieceFrame(name), pieceBody(name)];
          t = new Texture({
            source: whole.source,
            frame: new Rectangle(f.x + b.x, f.y + b.y, b.width, b.height),
          });
          cut.set(name, t);
        }
        return t;
      };
      return { texture, fair };
    },
    () => {
      loading = null;
      return null;
    },
  );
  return loading;
}

/** Where the dark copies of a clay pawn stand around it to make its edge. */
const EDGE = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/**
 * Adds a near-white clay pawn or its base in `color`, feet at the origin, over an edge in a dark tone of that colour.
 * `g` grows by the figure only, not by its picture's margins: taps and names go by its bounds.
 */
export function drawPawnPiece(
  g: Graphics,
  pieces: Pieces,
  name: PieceName,
  color: number,
  s: number,
): void {
  const texture = pieces.texture(name);
  const body = pieceBody(name);
  const px = (PAWN_FRAME.width * s) / pieceFrame(name).width;
  const [x, y] = [body.x * px - PAWN_FRAME.footX * s, body.y * px - PAWN_FRAME.footY * s];
  const [w, h] = [body.width * px, body.height * px];
  const edge = Math.max(0.6, 0.3 * s);
  for (const [dx, dy] of EDGE)
    g.texture(texture, clayEdge(color), x + dx * edge, y + dy * edge, w, h);
  g.texture(texture, color, x, y, w, h);
}
