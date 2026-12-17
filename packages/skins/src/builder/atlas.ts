/**
 * Texture atlases for raster building art (#77 decision 4): shelf packing into sheets of at most
 * ATLAS_MAX × ATLAS_MAX pixels, in the PixiJS spritesheet JSON format.
 */
export const ATLAS_MAX = 2048;
export const ATLAS_PADDING = 2;

export interface Sprite {
  readonly id: string;
  readonly w: number;
  readonly h: number;
}
export interface Placed extends Sprite {
  readonly x: number;
  readonly y: number;
}
export interface Sheet {
  readonly width: number;
  readonly height: number;
  readonly sprites: Placed[];
}

/** Deterministic: tallest first, then by id; a new sheet when the next shelf would not fit. */
export function packSprites(sprites: readonly Sprite[], max = ATLAS_MAX): Sheet[] {
  const sorted = [...sprites].sort((a, b) => b.h - a.h || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const sheets: Sheet[] = [];
  let placed: Placed[] = [];
  let x = 0;
  let y = 0;
  let shelf = 0;
  let width = 0;
  const close = (): void => {
    if (placed.length > 0) sheets.push({ width, height: y + shelf, sprites: placed });
    placed = [];
    x = 0;
    y = 0;
    shelf = 0;
    width = 0;
  };
  for (const s of sorted) {
    if (s.w > max || s.h > max) throw new Error(`${s.id}: ${s.w}×${s.h} is larger than an atlas`);
    if (x + s.w > max) {
      y += shelf + ATLAS_PADDING;
      x = 0;
      shelf = 0;
    }
    if (y + s.h > max) close();
    placed.push({ ...s, x, y });
    x += s.w + ATLAS_PADDING;
    shelf = Math.max(shelf, s.h);
    width = Math.max(width, x - ATLAS_PADDING);
  }
  close();
  return sheets;
}

/** PixiJS spritesheet data for one sheet; `image` is the hashed WebP file name next to the JSON. */
export function spritesheetJson(sheet: Sheet, image: string): unknown {
  const frames: Record<string, unknown> = {};
  for (const s of sheet.sprites) {
    frames[s.id] = {
      frame: { x: s.x, y: s.y, w: s.w, h: s.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s.w, h: s.h },
      sourceSize: { w: s.w, h: s.h },
    };
  }
  return {
    frames,
    meta: { image, format: 'RGBA8888', size: { w: sheet.width, h: sheet.height }, scale: 1 },
  };
}
