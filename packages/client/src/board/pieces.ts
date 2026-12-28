/**
 * Textures of the clay pictures (`pieceArt.ts`) for the board. Until they load, or if they do not, the board keeps its
 * vector shapes (`pawnShapes.ts`, `drawPlaque`, `drawPlaza`).
 */
import { Assets, Rectangle, Texture } from 'pixi.js';
import { fairUrl, type PieceName, pieceFrame, SHEET } from './pieceArt.ts';

export interface Pieces {
  readonly texture: (name: PieceName) => Texture;
  readonly fair: Texture;
}

let loading: Promise<Pieces | null> | null = null;

/** The pictures, loaded once for every board of the page; null when they cannot load (the next board tries again). */
export function loadPieces(): Promise<Pieces | null> {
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
          const f = pieceFrame(name);
          t = new Texture({
            source: whole.source,
            frame: new Rectangle(f.x, f.y, f.width, f.height),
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
