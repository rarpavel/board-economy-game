/**
 * Spec §25 З610: what a skin's own life is made of. A skin's module (`fantasy.ts`) builds its things once from these and
 * then moves only their transforms, alpha and, for a warped sprite, the corners of its grid. How to add a skin's own
 * life: README.md beside this file.
 */
import { Container, Graphics, MeshPlane, type Sprite } from 'pixi.js';
import { colorNumber } from '../../design/tokens.ts';
import type { IslandGeometry } from '../island.ts';
import type { Point } from '../path.ts';

export const TAU = Math.PI * 2;

/** The board a skin's life is built on; built again for a new size or a new pack. */
export interface SkinStage {
  /** Over the water, the ground and the centre piece; under owner marks, names, prices, buildings, tokens and dice. */
  readonly layer: Container;
  readonly geo: IslandGeometry;
  readonly width: number;
  readonly height: number;
  /** The pack's centre piece and its four ornaments on the water, as the board placed them. */
  readonly centre: Sprite | null;
  readonly ornaments: readonly Sprite[];
  /** CSS px per canvas px at the overview now (0 = unknown), for sizes that must read on a phone (`onScreen`). */
  readonly cssPerPx: () => number;
  /**
   * The skin's rare scene `name` (see `Rare`). The board keeps it while the life is built again for a new size, so a
   * scene does not come again sooner because a card opened and the board shrank.
   */
  readonly rare: (name: string, gaps: readonly number[], lengthMs: number) => Rare;
}

export interface SkinLife {
  /** One frame. `still`: nothing plays on the board now, so a rare scene may begin (one under way goes on). */
  step(dtMs: number, still: boolean): void;
  /** Everything that belongs to the board back as the pack drew it; `step` may go on later. */
  rest(): void;
}

export type SkinLifeFactory = (stage: SkinStage) => SkinLife;

/** 0 → 1 → 0 over `period` ms, from rest at `t` = 0. */
export function wave(t: number, period: number): number {
  return (1 - Math.cos((TAU * t) / period)) / 2;
}

/** 0 at `a`, 1 at `b` (either order), eased, held outside. */
export function smooth(a: number, b: number, v: number): number {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** 1 at `at`, falling off to nothing some two `r` away. */
export function near(at: Point, r: number, x: number, y: number): number {
  const d = ((x - at.x) ** 2 + (y - at.y) ** 2) / (r * r);
  return Math.exp(-d);
}

/** A soft light of radius `r`: a pale heart in a halo of `color`. */
export function glow(r: number, color: number, heart = colorNumber('card')): Graphics {
  return new Graphics()
    .circle(0, 0, r)
    .fill({ color, alpha: 0.22 })
    .circle(0, 0, r * 0.62)
    .fill({ color, alpha: 0.45 })
    .circle(0, 0, r * 0.32)
    .fill({ color: heart });
}

/** A four-pointed sparkle, `r` from its middle to a point. */
export function sparkle(r: number, color: number): Graphics {
  return new Graphics().star(0, 0, 4, r, r * 0.26).fill({ color });
}

/**
 * A scene that comes now and then: waits `gaps` in turn (a fixed sequence: no randomness on the board), begins only on a
 * still board and runs `lengthMs`. `step` gives its progress 0..1, or null while it waits.
 */
export class Rare {
  private readonly gaps: readonly number[];
  private readonly lengthMs: number;
  private wait = 0;
  private count = 0;
  private at = -1;

  constructor(gaps: readonly number[], lengthMs: number) {
    this.gaps = gaps;
    this.lengthMs = lengthMs;
  }

  /** How many scenes have ended. */
  get past(): number {
    return this.count;
  }

  step(dtMs: number, still: boolean): number | null {
    if (this.at < 0) {
      this.wait += dtMs;
      if (!still || this.wait < (this.gaps[this.count % this.gaps.length] ?? 0)) return null;
      this.wait = 0;
      this.at = 0;
    } else this.at += dtMs;
    if (this.at < this.lengthMs) return this.at / this.lengthMs;
    this.stop();
    this.count += 1;
    return null;
  }

  /** Cuts a scene short, and its wait starts again; a wait under way goes on where it stopped. */
  stop(): void {
    if (this.at >= 0) this.wait = 0;
    this.at = -1;
  }
}

const COLUMNS = 14;
const ROWS = 11;

/**
 * Stands in for a sprite of the pack and bends its picture (a breathing flank, a nodding head) without new art. `space`
 * holds the mesh and whatever is drawn over the picture, in the picture's own px from its top left corner.
 */
export class Warp {
  readonly space = new Container();
  private readonly sprite: Sprite;
  private readonly mesh: MeshPlane;
  private readonly home: Float32Array;

  constructor(sprite: Sprite, layer: Container) {
    this.sprite = sprite;
    this.mesh = new MeshPlane({
      texture: sprite.texture,
      verticesX: COLUMNS,
      verticesY: ROWS,
    });
    // Over Pixi's 100 vertices a mesh leaves the batch by itself, which costs draw calls.
    this.mesh.geometry.batchMode = 'batch';
    this.home = this.mesh.geometry.positions.slice();
    this.space.addChild(this.mesh);
    this.space.scale.copyFrom(sprite.scale);
    this.space.position.set(
      sprite.x - sprite.anchor.x * sprite.texture.width * sprite.scale.x,
      sprite.y - sprite.anchor.y * sprite.texture.height * sprite.scale.y,
    );
    layer.addChild(this.space);
    this.show(true);
  }

  /** The bent picture in the sprite's place, or the sprite itself. */
  show(on: boolean): void {
    if (!this.sprite.destroyed) this.sprite.visible = !on;
  }

  /** Moves every corner of the grid by `by(x, y)` picture px. */
  bend(by: (x: number, y: number) => Point): void {
    const p = this.mesh.geometry.positions;
    for (let i = 0; i < p.length; i += 2) {
      const x = this.home[i] ?? 0;
      const y = this.home[i + 1] ?? 0;
      const d = by(x, y);
      p[i] = x + d.x;
      p[i + 1] = y + d.y;
    }
    this.mesh.geometry.getBuffer('aPosition').update();
  }
}

/** The pack's ornaments bobbing on their places, each in its own time. */
export class Bob {
  private readonly homes: readonly { readonly s: Sprite; readonly x: number; readonly y: number }[];

  constructor(sprites: readonly Sprite[]) {
    this.homes = sprites.map((s) => ({ s, x: s.x, y: s.y }));
  }

  /** At time `t` ms, up to `dx` and `dy` canvas px either way. */
  step(t: number, dx: number, dy: number): void {
    this.homes.forEach(({ s, x, y }, k) => {
      if (s.destroyed) return;
      s.position.set(
        x + dx * Math.sin((TAU * t) / 16000 + k * 1.9),
        y + dy * Math.sin((TAU * t) / 5200 + k * 1.3),
      );
    });
  }

  rest(): void {
    for (const { s, x, y } of this.homes) if (!s.destroyed) s.position.set(x, y);
  }
}
