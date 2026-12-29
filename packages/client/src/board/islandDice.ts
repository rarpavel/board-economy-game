/**
 * Dice on the island (island fix plan I-M4, island audit 3 H2, audit 1 H7; replaces redesign line G4): the two dice
 * are thrown onto the plaza, on the side of the player who rolls, in world coordinates, so they never lie over the
 * cells and their names. They keep one size on screen at any zoom (≥ 32 CSS px on a 360 px phone, requirement 4),
 * each with a shadow on the ground. Faces change while they tumble and the thrown faces show only in the last
 * DICE_FINAL_MS; the sum sits on a honey plate in the brand font, a double on an accent plate with a ring flash. The
 * tumble itself is `motion/dice.ts` (one timeline on the motion clock).
 */
import { Container, Graphics, Text } from 'pixi.js';
import { colorNumber, fontFamilies } from '../design/tokens.ts';
import type { DiceRoll } from '../motion/dice.ts';
import { DICE_FACE_MS, DICE_FINAL_MS } from '../motion/timing.ts';
import { BASE_DICE, type DiceLook } from './looks.ts';
import type { Point } from './path.ts';
import { diePiece } from './pieceArt.ts';
import type { Pieces } from './pieces.ts';
import { releaseText } from './releaseText.ts';
import { DIE_PX, SUM_FONT_PX } from './sizes.ts';

const DIE = DIE_PX;
/** Pips of a die face on a 3×3 grid (prototype `PIPS`). */
const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
/** Share of the way from the plaza's centre to its rim, towards the roller's token, where the dice land. */
const TOWARDS = 0.25;
/** Gap between the plate's bottom and the dice tops, and the plate's padding, in canvas px. */
const PLATE_GAP = 8;
const PLATE_PAD_X = 12;
const PLATE_PAD_Y = 5;

/**
 * Where the dice land, in world px: from the plaza's centre `TOWARDS` of the way to its rim in the direction of the
 * roller's token (`toward`), so a camera close on that token still sees them. The centre without a token.
 */
export function diceAnchor(centre: Point, plaza: readonly Point[], toward: Point | null): Point {
  if (toward === null) return centre;
  const dx = toward.x - centre.x;
  const dy = toward.y - centre.y;
  const len = Math.hypot(dx, dy);
  if (len === 0 || plaza.length === 0) return centre;
  const ux = dx / len;
  const uy = dy / len;
  // The plaza's reach in that direction: the furthest rim point along it.
  let reach = 0;
  for (const p of plaza) reach = Math.max(reach, (p.x - centre.x) * ux + (p.y - centre.y) * uy);
  const d = Math.min(len, reach) * TOWARDS;
  return { x: centre.x + ux * d, y: centre.y + uy * d };
}

/**
 * The face a die shows while it tumbles: a fixed sequence from the event's number (`seed`), a new face every
 * DICE_FACE_MS, never the same twice in a row, and the thrown face (`final`) in the last DICE_FINAL_MS. No randomness:
 * Math.random is forbidden, and a replay looks the same.
 */
export function tumbleFace(
  seed: number,
  die: number,
  elapsedMs: number,
  durationMs: number,
  final: number,
): number {
  if (elapsedMs >= durationMs - DICE_FINAL_MS) return final;
  const step = Math.floor(elapsedMs / DICE_FACE_MS);
  // A mix of the step, so the faces wander over all six instead of cycling a few.
  const face = (k: number): number => 1 + ((seed * 7 + die * 11 + k * 5 + ((k * k) >> 1)) % 6);
  const f = face(step);
  return step > 0 && f === face(step - 1) ? 1 + (f % 6) : f;
}

export class IslandDice {
  /** In the world layer at the anchor; scaled against the camera, so its children are in canvas px. */
  readonly layer = new Container();
  readonly roll: DiceRoll;
  private readonly dice: readonly [Graphics, Graphics];
  private readonly shadows: readonly [Graphics, Graphics];
  private readonly plate = new Container();
  private readonly plateBack = new Graphics();
  private readonly sumText: Text;
  private look: DiceLook = BASE_DICE;
  private faces: [number, number] = [1, 1];
  private shown: [number, number] = [0, 0];
  private pieces: Pieces | null = null;

  /** Radius of a ring around both dice, in canvas px. */
  static readonly SPAN = DIE * 1.45;

  constructor() {
    this.layer.label = 'dice';
    const shadow = (): Graphics =>
      new Graphics().ellipse(0, 0, DIE * 0.5, DIE * 0.14).fill({ color: colorNumber('ink') });
    this.shadows = [shadow(), shadow()];
    this.dice = [new Graphics(), new Graphics()];
    this.sumText = new Text({
      text: '',
      style: {
        fontSize: SUM_FONT_PX,
        fontWeight: '700',
        fill: colorNumber('ink'),
        fontFamily: fontFamilies['display'] ?? 'system-ui',
      },
    });
    this.sumText.anchor.set(0.5);
    this.plate.addChild(this.plateBack, this.sumText);
    this.plate.position.set(0, -DIE * 0.5 - PLATE_GAP - SUM_FONT_PX * 0.5 - PLATE_PAD_Y);
    this.layer.addChild(...this.shadows, ...this.dice, this.plate);
    this.roll = {
      dice: this.dice,
      sum: this.plate,
      rest: [
        { x: -DIE * 0.62, y: 0 },
        { x: DIE * 0.62, y: 6 },
      ],
      // Thrown in from the near side, like the prototype's tumble from below.
      drop: DIE,
    };
    for (const s of this.shadows) s.visible = false;
  }

  /** The board is going away (see `releaseText`). */
  release(): void {
    releaseText(this.sumText);
  }

  /** A new roll: where it lands (world px), the faces, the sum's line, the material and whether it is a double. */
  start(
    at: Point,
    faces: readonly [number, number],
    label: string,
    look: DiceLook,
    double: boolean,
  ): void {
    this.layer.position.set(at.x, at.y);
    this.faces = [faces[0], faces[1]];
    this.look = look;
    this.shown = [0, 0];
    this.sumText.text = label;
    const w = this.sumText.width + PLATE_PAD_X * 2;
    const h = SUM_FONT_PX + PLATE_PAD_Y * 2;
    this.plateBack
      .clear()
      .roundRect(-w / 2, -h / 2, w, h, h / 2)
      .fill({ color: colorNumber(double ? 'primary' : 'honey') })
      .stroke({ width: 2, color: colorNumber(double ? 'primary-pressed' : 'honey-lip') });
    this.sumText.style.fill = colorNumber(double ? 'ink-inverse' : 'ink');
  }

  /** The clay dice arrived: the next face takes them. */
  setPieces(pieces: Pieces): void {
    this.pieces = pieces;
    this.shown = [0, 0];
  }

  /** Faces at `elapsedMs` of a tumble of `durationMs` from event `seed`; the thrown faces with no time. */
  showFaces(seed: number, elapsedMs: number, durationMs: number): void {
    for (const k of [0, 1] as const) {
      const v =
        durationMs <= 0 ? this.faces[k] : tumbleFace(seed, k, elapsedMs, durationMs, this.faces[k]);
      if (v !== this.shown[k]) {
        this.shown[k] = v;
        drawDie(this.dice[k], v, this.look, this.pieces);
      }
    }
  }

  /**
   * Per frame: one size on screen at any zoom, shadows on the ground under each die. `gain` (the board keeps it ≤ 1) shrinks the dice
   * and the sum together where the island is small on screen (re-audit r2 u4 H4: a phone held sideways).
   */
  frame(worldScale: number, gain = 1): void {
    this.layer.scale.set(worldScale > 0 ? gain / worldScale : gain);
    this.dice.forEach((die, k) => {
      const shadow = this.shadows[k] as Graphics;
      shadow.visible = die.visible;
      if (!die.visible) return;
      // The die rolls along the ground (it comes in from the near side), so its shadow stays right under it.
      shadow.position.set(die.x, die.y + DIE * 0.56);
      shadow.scale.set(die.scale.x);
      shadow.alpha = die.alpha * 0.28;
    });
  }
}

function drawDie(g: Graphics, value: number, look: DiceLook, pieces: Pieces | null): void {
  const half = DIE / 2;
  const cell = DIE / 4;
  g.clear().roundRect(-half, -half, DIE, DIE, DIE / 6);
  if (pieces === null)
    g.fill({ color: colorNumber(look.face) }).stroke({ width: 3, color: colorNumber('ink') });
  else
    g.stroke({ width: 3, color: colorNumber('ink') }).texture(
      pieces.texture(diePiece(look.face)),
      undefined,
      -half,
      -half,
      DIE,
      DIE,
    );
  for (const i of PIPS[value] ?? []) {
    g.circle(((i % 3) - 1) * cell, (Math.floor(i / 3) - 1) * cell, DIE / 12).fill({
      color: colorNumber(look.pip),
    });
  }
}
