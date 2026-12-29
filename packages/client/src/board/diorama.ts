/**
 * Skin-driven diorama layer over the grey board (#79): building sprites per cell from the pack's textures, Y-sorted
 * in a `world` container, the third-stage star (D204), and growth/shrink on UPGRADE_BUILT / UPGRADE_SOLD. It holds no
 * game state: levels come from the projected state (`model.ts`), animations from the event queue (#50). It runs on
 * BoardView's one ticker and reports `busy` so the ticker stops when idle.
 *
 * The plot (the level-0 art: the first house on its yard) stays under every stage, and upgrade stages stand on it
 * (island audit 3 H1: without the yard, stage 1 looked smaller than the plot). The plot never scales; only the stage
 * on it squats, grows and shrinks (island plan I-M3).
 */
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { colorNumber } from '../design/tokens.ts';
import {
  BUILD_GROW_END,
  BUILD_SQUAT_END,
  GROW_FROM_Y,
  GROW_OVERSHOOT,
  SQUAT_SCALE_Y,
} from '../motion/timing.ts';
import { backOut } from './effects.ts';
import type { Config } from './model.ts';
import type { Point } from './path.ts';

type Level = 0 | 1 | 2 | 3;
type SkinCell = SkinManifest['cells'][string];

/**
 * Width of a building sprite in board px. The plot takes about 0.6 of the sprite, so it comes to 43 px against the
 * at most 43 px between cell centres along the road: plots stand side by side or overlap, Y-sorted (tools/README.md).
 */
export const BUILDING_WIDTH = 72;
/** Smallest scale during growth and shrink. */
const MIN_SCALE = 0.6;
/** Sprite anchor height: the plot's ground line sits at 0.85 of the texture, on the cell centre. */
const ANCHOR_Y = 0.85;
/** Gap between the roof and the star's centre, in board px (the star's outer radius is 7). */
const STAR_GAP = 6;
/**
 * A plot with nothing built on it (level 0) is tinted with the sand, like unpainted clay. The plot art is the first
 * house on its yard and the first stage is the same house, so a plot in full colour made the first upgrade change
 * nothing on the island (round-2 audit, island-3 H1). The first upgrade grows the house on it in full colour. A tint,
 * not alpha: a see-through plot showed its neighbours and the tile edges through it. Re-audit r3 i1 M2: the sand
 * (L* 87) barely changed the art and a fresh island looked built up; unpainted clay (L* 71) reads as not built yet.
 */
export const PLOT_BARE_TINT = 'island-plot-bare';
/** Share of BUILDING_WIDTH a building's art covers across (the rest is transparent padding), for `covers`. */
const COVER_WIDTH = 0.8;
/** The star's outer radius in board px, for `covers`. */
const STAR_R = 7;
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
 * new one grows in the second (ease-out). Builds play `buildFrame` and sales `saleFrame` (I-M3).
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

/**
 * A build at `t` ∈ [0, 1] of its slot (island plan I-M3, audit 3 H1): the old stage squats to SQUAT_SCALE_Y, the new
 * one grows up from GROW_FROM_Y with a back.out overshoot, and the last part is the third stage's star popping in
 * (`star` 0 → past 1 → 1; 0 while it has not started). Only the height squats and grows: the stage stays on its plot.
 */
export function buildFrame(
  from: Level,
  to: Level,
  t: number,
): { readonly level: Level; readonly scaleY: number; readonly star: number } {
  const k = Math.min(1, Math.max(0, t));
  if (k < BUILD_SQUAT_END) {
    return { level: from, scaleY: 1 - (1 - SQUAT_SCALE_Y) * (k / BUILD_SQUAT_END), star: 0 };
  }
  const g = Math.min(1, (k - BUILD_SQUAT_END) / (BUILD_GROW_END - BUILD_SQUAT_END));
  const scaleY = GROW_FROM_Y + (1 - GROW_FROM_Y) * backOut(g, GROW_OVERSHOOT);
  const star =
    to === 3 && k >= BUILD_GROW_END
      ? backOut((k - BUILD_GROW_END) / (1 - BUILD_GROW_END), GROW_OVERSHOOT)
      : 0;
  return { level: to, scaleY, star };
}

/**
 * A sale at `t` ∈ [0, 1] of its slot (island plan I-M3): only the height changes, like a build backwards. The old
 * stage sinks to GROW_FROM_Y in the first half (ease-in, its star shrinking away), then the lower stage rises from
 * SQUAT_SCALE_Y to its height (ease-out). The stage stays on its plot.
 */
export function saleFrame(
  from: Level,
  to: Level,
  t: number,
): { readonly level: Level; readonly scaleY: number; readonly star: number } {
  const k = Math.min(1, Math.max(0, t));
  if (k < 0.5) {
    const u = k / 0.5;
    return {
      level: from,
      scaleY: 1 - (1 - GROW_FROM_Y) * u * u,
      star: from === 3 ? 1 - u : 0,
    };
  }
  const u = (k - 0.5) / 0.5;
  const ease = 1 - (1 - u) * (1 - u);
  return { level: to, scaleY: SQUAT_SCALE_Y + (1 - SQUAT_SCALE_Y) * ease, star: 0 };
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
  /** The level-0 art, under every stage; it never scales. Clay-tinted at level 0 (`PLOT_BARE_TINT`). */
  readonly plot: Sprite;
  /** The plot's contact shadow: only under a built-up property. */
  readonly shadow: Graphics;
  /** The upgrade stage on the plot; hidden at level 0. */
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
  /** Contact shadows of the plots (island plan I-V1), under every building: the owner adds it below `world`. */
  readonly shadows = new Container();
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
    this.shadows.label = 'diorama-shadows';
    config.board.forEach((def, i) => {
      const skinCell = skin.cells[String(i)];
      if (buildingAsset(def.kind, skinCell, 0) === null) return;
      const p = cellCenter(i);
      const label = skinCell?.a11y ?? `cell-${i}`;
      const plot = new Sprite();
      plot.anchor.set(0.5, ANCHOR_Y);
      plot.position.set(p.x, p.y);
      plot.zIndex = p.y;
      plot.label = label;
      const id = buildingAsset(def.kind, skinCell, 0);
      const tex = id === null ? undefined : texture(id);
      plot.visible = tex !== undefined;
      if (tex !== undefined) {
        plot.texture = tex;
        plot.scale.set(tex.width === 0 ? 1 : BUILDING_WIDTH / tex.width);
      }
      // Island plan I-V1: a property's slab casts a soft shadow on its tile, away from the light (from the left).
      // Infrastructure art has no slab of its own in every pack (the island's wind farm stands on bare ground).
      const shadow = contactShadow();
      shadow.position.set(p.x, p.y);
      shadow.visible = plot.visible && def.kind === 'property';
      const sprite = new Sprite();
      sprite.anchor.set(0.5, ANCHOR_Y);
      sprite.position.set(p.x, p.y);
      sprite.zIndex = p.y + 0.25;
      sprite.label = `${label} · stage`;
      const star = starMark();
      star.position.set(p.x, p.y);
      star.zIndex = p.y + 0.5;
      star.visible = false;
      this.shadows.addChild(shadow);
      this.world.addChild(plot, sprite, star);
      const b: Building = {
        plot,
        shadow,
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

  /** The ground point a cell's building stands on, in world px (lift left out); null without a building. */
  standOf(cell: number): Point | null {
    const b = this.buildings.get(cell);
    return b === undefined ? null : { x: b.plot.x, y: b.plot.y - b.lift };
  }

  get busy(): boolean {
    for (const b of this.buildings.values()) if (b.anim !== null) return true;
    return false;
  }

  /**
   * Re-audit r2 i4 M6: the pack's other files arrived (`rest`): the plots and stages take their textures now, without
   * a new layer (the board used to be built twice on every start).
   */
  refreshTextures(): void {
    for (const b of this.buildings.values()) {
      const id = buildingAsset(b.kind, b.skin, 0);
      const tex = id === null ? undefined : this.texture(id);
      b.plot.visible = tex !== undefined;
      if (tex !== undefined && b.plot.texture !== tex) {
        b.plot.texture = tex;
        b.plot.scale.set(tex.width === 0 ? 1 : BUILDING_WIDTH / tex.width);
      }
      b.shadow.visible = b.plot.visible && b.kind === 'property';
      if (b.anim === null) this.show(b, b.level, 1);
    }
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
      const t = a.elapsed / a.durationMs;
      if (a.to > a.from) {
        const f = buildFrame(a.from, a.to, t);
        this.show(b, f.level, 1, f.scaleY, f.star);
      } else {
        const f = saleFrame(a.from, a.to, t);
        this.show(b, f.level, 1, f.scaleY, f.star);
      }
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
    b.plot.y += d;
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
      // The plot and the stage standing on it both belong to the cell.
      for (const sprite of [b.plot, b.sprite]) {
        const tex = sprite.texture;
        if (!sprite.visible || tex.width === 0) continue;
        const mask = textureAlpha(tex)?.mask;
        if (mask === undefined) continue;
        const k = sprite.scale.x;
        boxes.push({
          cell,
          x: sprite.x,
          y: sprite.y,
          width: tex.width * k,
          height: tex.height * k,
          mask,
        });
      }
    }
    return buildingHit(boxes, p);
  }

  /**
   * Re-audit r3 i1 M3/L1: what each building covers from its roof down to its ground line, and its star, in board px:
   * the names find spots off them (the names lie under the buildings and were half hidden). The slab in front of the
   * ground line stays free: a name may lie on its own tile there. Sides trimmed by the art's usual padding.
   */
  covers(): { x: number; y: number; w: number; h: number }[] {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const b of this.buildings.values()) {
      const sprite = b.sprite.visible ? b.sprite : b.plot;
      const tex = sprite.texture;
      if (sprite.visible && tex.width > 0) {
        const k = sprite.scale.y;
        const top = starY(sprite.y, tex.height, k, textureAlpha(tex)?.roof ?? null) + STAR_GAP;
        const w = BUILDING_WIDTH * COVER_WIDTH;
        out.push({ x: sprite.x - w / 2, y: top, w, h: Math.max(0, sprite.y - top) });
      }
      if (b.star.visible)
        out.push({ x: b.star.x - STAR_R, y: b.star.y - STAR_R, w: 2 * STAR_R, h: 2 * STAR_R });
    }
    return out;
  }

  /**
   * Island plan I-M5: roof tops of the built-up properties (level 2 and up), tallest first, then by cell: where the
   * life layer lets smoke rise. Empty while every building animates or none is built up.
   */
  roofs(): Point[] {
    const tops: { readonly level: number; readonly cell: number; readonly at: Point }[] = [];
    for (const [cell, b] of this.buildings) {
      if (b.kind !== 'property' || b.level < 2 || b.anim !== null || !b.sprite.visible) continue;
      const tex = b.sprite.texture;
      if (tex.width === 0) continue;
      const y = starY(
        b.sprite.y,
        tex.height,
        BUILDING_WIDTH / tex.width,
        textureAlpha(tex)?.roof ?? null,
      );
      // On the roof, right of the middle: the third stage's star stays clear of the smoke.
      tops.push({
        level: b.level,
        cell,
        at: { x: b.sprite.x + BUILDING_WIDTH * 0.18, y: y + STAR_GAP },
      });
    }
    tops.sort((a, b) => b.level - a.level || a.cell - b.cell);
    return tops.map((t) => t.at);
  }

  private indexOf(b: Building): number {
    for (const [i, x] of this.buildings) if (x === b) return i;
    return -1;
  }

  /**
   * The stage of `level` on the plot, at `scale` (`scaleY` for its height alone). `star` is the star's pop: a number
   * while a build plays (0 = not yet), undefined once the stage is still.
   */
  private show(b: Building, level: Level, scale: number, scaleY = scale, star?: number): void {
    b.level = level;
    if (b.kind === 'property') {
      // Infrastructure has no levels: its art stays at full strength.
      // White is no tint: the art as painted.
      b.plot.tint = level === 0 ? colorNumber(PLOT_BARE_TINT) : 'white';
      b.shadow.visible = b.plot.visible && level > 0;
    }
    // Level 0 is the plot itself; infrastructure and stages without art of their own show the plot alone.
    const id = level === 0 ? null : buildingAsset(b.kind, b.skin, level);
    const tex = id === null || id === b.skin?.asset ? undefined : this.texture(id);
    b.sprite.visible = tex !== undefined;
    if (tex !== undefined && b.sprite.texture !== tex) b.sprite.texture = tex;
    const base = tex === undefined || tex.width === 0 ? 1 : BUILDING_WIDTH / tex.width;
    b.sprite.scale.set(base * scale, base * scaleY);
    // D204: the third stage carries a star, on its own roof (on the plot's, for a pack without stage art).
    const roof = tex ?? (b.plot.visible ? b.plot.texture : undefined);
    const still = star === undefined && scale >= 1 && scaleY >= 1;
    b.star.visible =
      b.kind === 'property' &&
      level === 3 &&
      roof !== undefined &&
      (still || (star !== undefined && star > 0));
    b.star.scale.set(star ?? 1);
    if (b.star.visible && roof !== undefined) {
      // On the roof as it stands now: a sinking stage (sale) carries its star down with it.
      const sy = roof === tex ? scaleY : 1;
      b.star.y = starY(
        b.sprite.y,
        roof.height,
        (roof.width === 0 ? 1 : BUILDING_WIDTH / roof.width) * sy,
        textureAlpha(roof)?.roof ?? null,
      );
    }
  }
}

/**
 * Contact shadow of a plot's slab, in board px around the cell centre: the slab's footprint (about 0.55 of the 72 px
 * building width, a 2:1 iso diamond) shifted right and down, soft at its rim. Static, drawn once per building.
 */
export function contactShadow(): Graphics {
  const g = new Graphics();
  const ink = colorNumber('ink');
  const rx = BUILDING_WIDTH * 0.27;
  for (const [k, alpha] of [
    [1.1, 0.12],
    [0.92, 0.14],
  ] as const) {
    g.ellipse(4, 3, rx * k, rx * k * 0.5).fill({ color: ink, alpha });
  }
  return g;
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
