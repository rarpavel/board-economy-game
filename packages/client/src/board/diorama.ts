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

interface Building {
  readonly sprite: Sprite;
  readonly star: Graphics;
  readonly kind: Config['board'][number]['kind'];
  readonly skin: SkinCell | undefined;
  level: Level;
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
      sprite.anchor.set(0.5, 0.85);
      sprite.position.set(p.x, p.y);
      sprite.zIndex = p.y;
      sprite.label = skinCell?.a11y ?? `cell-${i}`;
      const star = starMark();
      star.position.set(p.x, p.y - BUILDING_WIDTH * 0.9);
      star.zIndex = p.y + 0.5;
      star.visible = false;
      this.world.addChild(sprite, star);
      const b: Building = { sprite, star, kind: def.kind, skin: skinCell, level: 0, anim: null };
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
    // D204: the third stage carries a star.
    b.star.visible = b.kind === 'property' && level === 3 && scale >= 1;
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
