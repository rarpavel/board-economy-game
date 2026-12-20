/**
 * Skin-driven diorama layer over the grey board (#79): building sprites per cell from the pack's textures, Y-sorted
 * in a `world` container, the third-stage star (D204), and growth/shrink on UPGRADE_BUILT / UPGRADE_SOLD. It holds no
 * game state: levels come from the projected state (`model.ts`), animations from the event queue (#50). It runs on
 * BoardView's one ticker and reports `busy` so the ticker stops when idle.
 */
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { colorNumber } from '../design/tokens.ts';
import type { Config } from './model.ts';
import type { Point } from './path.ts';

type Level = 0 | 1 | 2 | 3;
type SkinCell = SkinManifest['cells'][string];

/**
 * Width of a building sprite in board px. The plot takes about 0.6 of the sprite, so it comes to 43 px against the
 * 46 px between cells on the straight parts of the road: plots stand side by side, Y-sorted where the road bends.
 */
export const BUILDING_WIDTH = 72;
/** Smallest scale during growth and shrink. */
const MIN_SCALE = 0.6;
/** Sprite anchor height: the plot's ground line sits at 0.85 of the texture, on the cell centre. */
const ANCHOR_Y = 0.85;
/** Gap between the roof and the star's centre, in board px (the star's outer radius is 7). */
const STAR_GAP = 6;
/** Alpha (0–255) from which a pixel counts as part of the building, not its soft edge. */
const OPAQUE_ALPHA = 16;

/** Asset of a cell at a level: the plot at 0, upgrade stages 1–3 for objects; infrastructure has one; else none. */
export function buildingAsset(
  kind: Config['board'][number]['kind'],
  cell: SkinCell | undefined,
  level: Level,
): string | null {
  if (cell === undefined) return null;
  if (kind === 'infra') return cell.asset;
  if (kind !== 'property') return null;
  return level === 0 ? cell.asset : (cell.upgradeAssets?.[level - 1] ?? cell.asset);
}

/**
 * Scale and which level to show at `t` ∈ [0, 1] of a level change: the old building shrinks in the first half, the
 * new one grows in the second (ease-out), so build and sell read the same way both directions.
 */
export function levelChangeFrame(
  from: Level,
  to: Level,
  t: number,
): { readonly level: Level; readonly scale: number } {
  const k = Math.min(1, Math.max(0, t));
  if (k < 0.5) return { level: from, scale: 1 - (1 - MIN_SCALE) * (k / 0.5) };
  const u = (k - 0.5) / 0.5;
  const ease = 1 - (1 - u) * (1 - u);
  return { level: to, scale: MIN_SCALE + (1 - MIN_SCALE) * ease };
}

/** First row of an RGBA image with a pixel at or above `alpha`, or `null` when the image is empty. */
export function firstOpaqueRow(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  alpha = OPAQUE_ALPHA,
): number | null {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if ((data[(y * width + x) * 4 + 3] ?? 0) >= alpha) return y;
  }
  return null;
}

/**
 * Board y of the star's centre (D204): just above the roof of the shown building. `roofShare` is the roof's row as a
 * share of the texture height (the art is padded: the roof sits at 0.2–0.55 of a 384 px stage-3 texture). Without
 * it the star sits on the texture's top edge.
 */
export function starY(
  cellY: number,
  textureHeight: number,
  scale: number,
  roofShare: number | null,
): number {
  return cellY + ((roofShare ?? 0) - ANCHOR_Y) * textureHeight * scale - STAR_GAP;
}

/** Side of a hit-mask block in texture px: 384 px art makes a 48 × 48 mask. */
const MASK_BLOCK = 8;

/** Which blocks of a texture hold part of the building: a coarse alpha mask for taps (island audit H5). */
export interface AlphaMask {
  readonly cols: number;
  readonly rows: number;
  /** Row-major, 1 where any pixel of the block is at or above the opaque alpha. */
  readonly bits: Uint8Array;
}

/** Coarse alpha mask of an RGBA image in `block`-px squares (the last row and column may be partial). */
export function alphaMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  block = MASK_BLOCK,
  alpha = OPAQUE_ALPHA,
): AlphaMask {
  const cols = Math.ceil(width / block);
  const rows = Math.ceil(height / block);
  const bits = new Uint8Array(cols * rows);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / block) * cols;
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) >= alpha) bits[row + Math.floor(x / block)] = 1;
    }
  }
  return { cols, rows, bits };
}

/** Whether a point at `u`, `v` (shares of the texture's width and height) falls on an opaque block. */
export function maskHit(mask: AlphaMask, u: number, v: number): boolean {
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return false;
  return mask.bits[Math.floor(v * mask.rows) * mask.cols + Math.floor(u * mask.cols)] === 1;
}

/** A building as a tap sees it: its cell, its sprite's anchor point and size in board px, and its alpha mask. */
export interface BuildingHitBox {
  readonly cell: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly mask: AlphaMask;
}

/**
 * The cell of the building drawn under board point `p`, nearest (lowest on screen) first and, on a tie, the later
 * one, as the Y-sorted layer draws them; only opaque blocks count, so a tap through the art's transparent padding reaches what is behind.
 */
export function buildingHit(boxes: readonly BuildingHitBox[], p: Point): number | null {
  let best: BuildingHitBox | null = null;
  for (const b of boxes) {
    if (best !== null && b.y < best.y) continue;
    const u = (p.x - b.x) / b.width + 0.5;
    const v = (p.y - b.y) / b.height + ANCHOR_Y;
    if (maskHit(b.mask, u, v)) best = b;
  }
  return best?.cell ?? null;
}

interface TextureAlpha {
  /** Roof row as a share of the texture height; null for an empty texture. */
  readonly roof: number | null;
  readonly mask: AlphaMask;
}

const alphaCache = new WeakMap<Texture, TextureAlpha | null>();

/**
 * The roof row and hit mask of a texture, read once from its pixels and cached. `null` where pixels cannot be read
 * (no DOM canvas, a resource that is not an image).
 */
function textureAlpha(tex: Texture): TextureAlpha | null {
  const cached = alphaCache.get(tex);
  if (cached !== undefined) return cached;
  let found: TextureAlpha | null = null;
  const res: unknown = tex.source.resource;
  const { x, y, width, height } = tex.frame;
  if (
    typeof document !== 'undefined' &&
    width > 0 &&
    height > 0 &&
    ((typeof ImageBitmap !== 'undefined' && res instanceof ImageBitmap) ||
      (typeof HTMLImageElement !== 'undefined' && res instanceof HTMLImageElement) ||
      (typeof HTMLCanvasElement !== 'undefined' && res instanceof HTMLCanvasElement))
  ) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx !== null) {
        ctx.drawImage(res, x, y, width, height, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        const row = firstOpaqueRow(data, width, height);
        found = { roof: row === null ? null : row / height, mask: alphaMask(data, width, height) };
      }
    } catch {
      found = null;
    }
  }
  alphaCache.set(tex, found);
  return found;
}

interface Building {
  readonly sprite: Sprite;
  readonly star: Graphics;
  readonly kind: Config['board'][number]['kind'];
  readonly skin: SkinCell | undefined;
  level: Level;
  /** Board px the building stands raised by (tap bounce); its sprite and star carry it. */
  lift: number;
  anim: { from: Level; to: Level; elapsed: number; durationMs: number } | null;
}

export class DioramaLayer {
  /** Buildings and their stars, Y-sorted (D4-M9). */
  readonly world = new Container({ sortableChildren: true });
  private readonly buildings = new Map<number, Building>();
  private readonly texture: (id: string) => Texture | undefined;
  /** Latest levels from the state; a finished animation lands on these. */
  private levels: readonly Level[] = [];

  constructor(
    config: Config,
    skin: SkinManifest,
    cellCenter: (i: number) => Point,
    texture: (id: string) => Texture | undefined,
  ) {
    this.texture = texture;
    this.world.label = 'diorama';
    config.board.forEach((def, i) => {
      const skinCell = skin.cells[String(i)];
      if (buildingAsset(def.kind, skinCell, 0) === null) return;
      const p = cellCenter(i);
      const sprite = new Sprite();
      sprite.anchor.set(0.5, ANCHOR_Y);
      sprite.position.set(p.x, p.y);
      sprite.zIndex = p.y;
      sprite.label = skinCell?.a11y ?? `cell-${i}`;
      const star = starMark();
      star.position.set(p.x, p.y);
      star.zIndex = p.y + 0.5;
      star.visible = false;
      this.world.addChild(sprite, star);
      const b: Building = {
        sprite,
        star,
        kind: def.kind,
        skin: skinCell,
        level: 0,
        lift: 0,
        anim: null,
      };
      this.buildings.set(i, b);
      this.show(b, 0, 1);
    });
  }

  get busy(): boolean {
    for (const b of this.buildings.values()) if (b.anim !== null) return true;
    return false;
  }

  /** Levels of every cell from the state, at once; a running animation keeps playing towards its target. */
  setLevels(levels: readonly Level[]): void {
    this.levels = levels;
    for (const [i, b] of this.buildings) {
      const level = levels[i] ?? 0;
      if (b.anim !== null) continue;
      if (level !== b.level) this.show(b, level, 1);
    }
  }

  /**
   * UPGRADE_BUILT / UPGRADE_SOLD: the cell changes `from` → `to` over `durationMs` (0 = at once). `from` comes from the
   * event, because the state that carries the new level usually arrives before the queue plays the event.
   */
  change(cell: number, from: Level, to: Level, durationMs: number): void {
    const b = this.buildings.get(cell);
    if (b === undefined) return;
    if (durationMs <= 0 || from === to) {
      b.anim = null;
      this.show(b, to, 1);
      return;
    }
    b.anim = { from, to, elapsed: 0, durationMs };
    this.step(0);
  }

  step(dt: number): void {
    for (const b of this.buildings.values()) {
      const a = b.anim;
      if (a === null) continue;
      a.elapsed += dt;
      const f = levelChangeFrame(a.from, a.to, a.elapsed / a.durationMs);
      this.show(b, f.level, f.scale);
      if (a.elapsed >= a.durationMs) {
        b.anim = null;
        // The state may have moved on meanwhile (queue jump, more builds): land on its level.
        this.show(b, this.levels[this.indexOf(b)] ?? a.to, 1);
      }
    }
  }

  /** Raises a cell's building by `dy` board px (negative = up) over where it stands; 0 puts it back. */
  lift(cell: number, dy: number): void {
    const b = this.buildings.get(cell);
    if (b === undefined || b.lift === dy) return;
    const d = dy - b.lift;
    b.sprite.y += d;
    b.star.y += d;
    b.lift = dy;
  }

  /**
   * The cell of the building drawn under board point `p` (island audit H5): a tap on a house picks its own cell, not
   * the tile behind it. Null off every building, and where a texture's pixels cannot be read.
   */
  buildingAt(p: Point): number | null {
    const boxes: BuildingHitBox[] = [];
    for (const [cell, b] of this.buildings) {
      const tex = b.sprite.texture;
      if (!b.sprite.visible || tex.width === 0) continue;
      const mask = textureAlpha(tex)?.mask;
      if (mask === undefined) continue;
      const k = b.sprite.scale.x;
      boxes.push({
        cell,
        x: b.sprite.x,
        y: b.sprite.y,
        width: tex.width * k,
        height: tex.height * k,
        mask,
      });
    }
    return buildingHit(boxes, p);
  }

  private indexOf(b: Building): number {
    for (const [i, x] of this.buildings) if (x === b) return i;
    return -1;
  }

  private show(b: Building, level: Level, scale: number): void {
    b.level = level;
    const id = buildingAsset(b.kind, b.skin, level);
    const tex = id === null ? undefined : this.texture(id);
    b.sprite.visible = tex !== undefined;
    if (tex !== undefined && b.sprite.texture !== tex) b.sprite.texture = tex;
    const base = tex === undefined || tex.width === 0 ? 1 : BUILDING_WIDTH / tex.width;
    b.sprite.scale.set(base * scale);
    // D204: the third stage carries a star, on its own roof.
    b.star.visible = b.kind === 'property' && level === 3 && scale >= 1 && tex !== undefined;
    if (b.star.visible && tex !== undefined) {
      b.star.y = starY(b.sprite.y, tex.height, base, textureAlpha(tex)?.roof ?? null);
    }
  }
}

/** Five-point star, drawn once per building (static, not per frame). */
function starMark(): Graphics {
  const pts: number[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? 7 : 3;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new Graphics()
    .poly(pts, true)
    .fill({ color: colorNumber('honey') })
    .stroke({ width: 1.2, color: colorNumber('ink') });
}
