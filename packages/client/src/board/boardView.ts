/**
 * PixiJS board: the island diorama of design artboard B01 (water, cliff, sand, a tile per cell in its group's colour,
 * cell icons, the fair plaza), with owner flags, level marks, mortgage hatching and pawn figurines over it, all colors
 * from design tokens or the skin pack. Buildings come from the pack (`diorama.ts`). Marks follow the server state at
 * once; pawns follow the event queue (#50), which never holds the server back (Z23). Pawn hops are motion timelines
 * (#88); the ticker that steps them belongs to the motion queue, which runs it only while something plays.
 */
import { Container, Graphics, Sprite, Text, type Application, type Texture } from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { Camera } from '../motion/camera.ts';
import { clearDice, hideDice, rollDice, type DiceRoll } from '../motion/dice.ts';
import {
  dropMotionOf,
  fadeIn,
  hopAlong,
  stopMotionOf,
  visibleHops,
  type Playing,
} from '../motion/hop.ts';
import { ECONOMY_FPS, FADE_MS, MIN_HOP_MS, ZOOM, type MotionMode } from '../motion/timing.ts';
import { colorNumber } from '../design/tokens.ts';
import { hexNumber, skinGroups } from '../skin/palette.ts';
import { DioramaLayer } from './diorama.ts';
import { flagShape } from './flags.ts';
import { boardModel, type CellView, type Config, type State } from './model.ts';
import { cellIcon, iconSvg } from './icons.ts';
import { islandGeometry, type IslandGeometry, type Quad } from './island.ts';
import { forwardPath, type Point } from './path.ts';
import { DIE_PX, SUM_FONT_PX } from './sizes.ts';

/** Flag ≥ 13 px tall even when the 600 px canvas is shown at 360 px (Z18): 11 × 2 × 0.6. */
const FLAG_SCALE = 2;
/** Pawn size in world units of the design generator (`board.py`: figurine × 1.5). */
const PAWN = 1.5;
/** Canvas px left around the island (cliff included). */
const MARGIN = 12;
/** Two pawns on one cell stand this far apart, in world units. */
const PAWN_GAP = 9;

/** Colours of the island; a pack with its own board (`environment`) replaces water, sand and plaza. */
interface Palette {
  readonly water: number;
  readonly deep: number;
  readonly sand: number;
  readonly cliff: number;
  readonly plaza: number;
  readonly meadow: number;
}

/** `t` of `a` over `b`, per channel. */
function mix(a: number, b: number, t: number): number {
  const ch = (shift: number): number =>
    Math.round(((a >> shift) & 255) * t + ((b >> shift) & 255) * (1 - t)) << shift;
  return ch(16) | ch(8) | ch(0);
}

function flat(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y]);
}
const DIE = DIE_PX;
const SUM_FONT = SUM_FONT_PX;
/** Pips of a die face on a 3×3 grid (prototype `PIPS`). */
const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export class BoardView {
  private readonly app: Application;
  private readonly config: Config;
  private readonly geo: IslandGeometry;
  private readonly marks = new Graphics();
  /** The skin's water, ground, shore, centre and ornaments under everything (issue 117, Z19); empty without them. */
  private readonly env = new Container();
  /** Island and tiles; redrawn in the skin's colours when a pack with its own board attaches (issue 117). */
  private readonly base = new Graphics();
  /** Cell icons over the tiles; a cell with a building of the pack has none. */
  private readonly icons = new Container();
  private skin: SkinManifest | null = null;
  private readonly tokens = new Map<number, Graphics>();
  private readonly tokenLayer = new Container();
  /** Board space: everything the camera moves and zooms (D4 «Для рушія»: world and screen apart). */
  private readonly world = new Container();
  /** Screen space: dice and their sum, never zoomed. */
  private readonly screen = new Container();
  private readonly dice: DiceRoll;
  private readonly sumText: Text;
  readonly camera: Camera;
  /** Where each token stands or lands. */
  private readonly spots = new Map<number, Point>();
  /** Skin-driven buildings over the grey marks (#79); null while no verified pack is loaded. */
  private diorama: DioramaLayer | null = null;
  private levels: readonly (0 | 1 | 2 | 3)[] = [];

  constructor(app: Application, config: Config) {
    this.app = app;
    this.config = config;
    const { width, height } = app.screen;
    this.geo = islandGeometry(width, height, MARGIN);
    this.camera = new Camera({ width, height });
    this.drawBase(this.base);
    this.drawIcons();
    this.world.addChild(this.base, this.env, this.icons, this.marks, this.tokenLayer);
    app.stage.addChild(this.world, this.screen);
    this.sumText = new Text({
      text: '',
      style: {
        fontSize: SUM_FONT,
        fontWeight: '700',
        fill: colorNumber('ink'),
        fontFamily: 'system-ui',
        stroke: { color: colorNumber('card'), width: 4 },
      },
    });
    this.sumText.anchor.set(0.5);
    this.sumText.position.set(width / 2, height - DIE - 30);
    const dieA = new Graphics();
    const dieB = new Graphics();
    this.screen.addChild(dieA, dieB, this.sumText);
    this.dice = {
      dice: [dieA, dieB],
      sum: this.sumText,
      rest: [
        { x: width / 2 - DIE * 0.65, y: height - DIE / 2 - 10 },
        { x: width / 2 + DIE * 0.65, y: height - DIE / 2 - 4 },
      ],
      drop: DIE * 3,
    };
    clearDice(this.dice);
    // The app does not auto-start its ticker (pixiApp.ts): draw now, then on change or while motion plays.
    app.render();
  }

  /** Drops the tokens' and dice motion; safe after the app was destroyed. */
  destroy(): void {
    for (const g of this.tokens.values()) dropMotionOf(g);
    for (const s of [...this.dice.dice, this.dice.sum]) dropMotionOf(s);
  }

  /** One frame of the camera; true while it still moves. */
  frame(dtMs: number): boolean {
    this.diorama?.step(dtMs);
    const moving = this.camera.step(dtMs);
    this.applyCamera();
    // A growing or shrinking building keeps the motion queue awake, like the camera.
    return moving || this.diorama?.busy === true;
  }

  /** Camera on a token's cell, zoomed in, while the dice roll. */
  focusToken(player: number, zoom: number = ZOOM): void {
    const g = this.tokens.get(player);
    if (g !== undefined) this.camera.lookAt(g.x, g.y, zoom);
  }

  /** Camera follows a (hopping) token, zoomed in. */
  followToken(player: number, zoom: number = ZOOM): void {
    const g = this.tokens.get(player);
    if (g !== undefined) this.camera.track(() => ({ x: g.x, y: g.y }), zoom);
  }

  /** Animation mode (#89) and economy (D32: 30 fps). */
  setMotion(mode: MotionMode, economy: boolean): void {
    this.camera.setMode(mode);
    this.app.ticker.maxFPS = economy ? ECONOMY_FPS : 0;
  }

  /** A decision card covers the bottom `px` of the board, in board px (Z1); the camera eases to keep its look above it. */
  setInset(px: number): void {
    this.camera.setInset(px);
  }

  /** A token's place on the board canvas, in board px after the camera (null without that token). */
  tokenOnBoard(player: number): { x: number; y: number } | null {
    const g = this.tokens.get(player);
    if (g === undefined) return null;
    const p = g.getGlobalPosition();
    return { x: p.x, y: p.y };
  }

  /** Camera back to the whole board. */
  overview(): void {
    this.camera.overview();
  }

  /** Camera at its target now (a full state, rejoin). */
  snapCamera(): void {
    this.camera.snap();
    this.applyCamera();
    this.redraw();
  }

  /** Dice of a roll in the screen layer: tumble in `durationMs`, then the sum `label`. */
  roll(faces: readonly [number, number], label: string, durationMs: number, calm = false): void {
    faces.forEach((v, k) => this.drawDie(this.dice.dice[k] as Graphics, v));
    this.sumText.text = label;
    rollDice(this.dice, durationMs, calm);
    this.redraw();
  }

  /** Dice and sum go away (after the sum's minimum hold). */
  hideDice(): void {
    hideDice(this.dice);
  }

  private applyCamera(): void {
    const t = this.camera.transform();
    this.world.scale.set(t.scale);
    this.world.position.set(t.x, t.y);
  }

  private drawDie(g: Graphics, value: number): void {
    const half = DIE / 2;
    const cell = DIE / 4;
    g.clear()
      .roundRect(-half, -half, DIE, DIE, DIE / 6)
      .fill({ color: colorNumber('card') })
      .stroke({ width: 3, color: colorNumber('ink') });
    for (const i of PIPS[value] ?? []) {
      g.circle(((i % 3) - 1) * cell, (Math.floor(i / 3) - 1) * cell, DIE / 12).fill({
        color: colorNumber('ink'),
      });
    }
  }

  /** Draws the current stage once, unless the running ticker draws the next frame anyway. */
  private redraw(): void {
    if (!this.app.ticker.started) this.app.render();
  }

  /** Owners, levels and mortgages of `state`, at once (public state comes from the server, not the queue). */
  render(state: State): void {
    this.marks.clear();
    const cells = boardModel(state, this.config);
    for (const c of cells) this.drawMarks(c);
    this.levels = cells.map((c) => c.level);
    this.diorama?.setLevels(this.levels);
    this.redraw();
  }

  /** Shows the buildings of a verified skin pack (#79) in the world layer, over the same board model. */
  attachSkin(skin: SkinManifest, texture: (id: string) => Texture | undefined): void {
    // Textures belong to the loaded pack, not to the layer: destroy the sprites only.
    this.diorama?.world.destroy({ children: true });
    this.diorama = new DioramaLayer(this.config, skin, (i) => this.cellCenter(i), texture);
    this.world.addChildAt(this.diorama.world, this.world.getChildIndex(this.tokenLayer));
    this.diorama.setLevels(this.levels);
    this.skin = skin;
    this.base.clear();
    this.drawBase(this.base, skinGroups(skin) ?? undefined, skin.environment);
    this.drawIcons();
    this.drawEnvironment(skin.environment, texture);
    this.redraw();
  }

  /**
   * UPGRADE_BUILT / UPGRADE_SOLD from the event queue: the building changes `from` → `to` over `durationMs`. The
   * motion queue keeps ticking while `frame()` reports it busy.
   */
  changeLevel(cell: number, from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3, durationMs: number): void {
    this.diorama?.change(cell, from, to, durationMs);
    this.redraw();
  }

  /** Puts every token on its cell (players not in the map leave the board); running hops are cut short. */
  placeTokens(positions: ReadonlyMap<number, number>): void {
    for (const g of this.tokens.values()) stopMotionOf(g);
    this.spots.clear();
    const byCell = new Map<number, number[]>();
    for (const [player, cell] of [...positions].sort((a, b) => a[0] - b[0])) {
      byCell.set(cell, [...(byCell.get(cell) ?? []), player]);
    }
    for (const [cell, players] of byCell) {
      players.forEach((player, k) =>
        this.spots.set(player, this.tokenSpot(cell, k, players.length)),
      );
    }
    for (const [player, spot] of this.spots) {
      const g = this.token(player);
      g.position.set(spot.x, spot.y);
      g.alpha = 1;
      g.visible = true;
    }
    for (const [player, g] of this.tokens) if (!this.spots.has(player)) g.visible = false;
    this.redraw();
  }

  /**
   * Hops a token forward from `from` to `to` in `durationMs` (#88), then lands it on `to` with a squash when `landing`
   * is set. «Швидкі» group long moves into fewer hops; «Менше руху» fades the token in on `to` instead (#90). The next
   * placeTokens or hop of the same token cuts it short. The caller's frame source must be running.
   */
  hop(
    player: number,
    from: number,
    to: number,
    durationMs: number,
    landing = true,
    mode: MotionMode = 'normal',
    onHop?: (index: number, pan: number) => void,
  ): Playing {
    const g = this.token(player);
    g.visible = true;
    dropMotionOf(g);
    g.alpha = 1;
    const path = forwardPath(from, to);
    const land = this.tokenSpot(to, 0, 1);
    const start = this.spots.get(player) ?? this.tokenSpot(from, 0, 1);
    this.spots.set(player, land);
    const points = [
      start,
      ...path.slice(1, -1).map((c) => this.tokenSpot(c, 0, 1)),
      ...(path.length > 1 ? [land] : []),
    ];
    if (mode === 'reduced') {
      stopMotionOf(g);
      g.position.set(land.x, land.y);
      // Never shorter than FADE_MS (item 3), also on others' turns (×0.7) and while the queue catches up.
      const playing = fadeIn(g, durationMs > 0 ? Math.max(durationMs, FADE_MS) : 0);
      this.redraw();
      return playing;
    }
    const playing = hopAlong(
      g,
      points.length > 1 ? points : [land],
      durationMs,
      landing,
      // «Швидкі»: a visible hop never takes less than MIN_HOP_MS (item 2), so a shorter slot makes fewer hops.
      mode === 'fast'
        ? Math.min(
            visibleHops(path.length - 1, mode),
            Math.max(1, Math.floor(durationMs / MIN_HOP_MS)),
          )
        : path.length - 1,
      onHop === undefined
        ? undefined
        : (index) => {
            // Screen position (the token sits in the camera-transformed world), clamped to the stereo field.
            const half = this.app.screen.width / 2;
            const x = g.getGlobalPosition().x;
            onHop(index, Math.max(-1, Math.min(1, (x - half) / half)));
          },
    );
    this.redraw();
    return playing;
  }

  private cellCenter(i: number): Point {
    return this.geo.cells[i] ?? { x: 0, y: 0 };
  }

  private tokenSpot(cell: number, k: number, n: number): Point {
    const p = this.cellCenter(cell);
    return { x: p.x + (k - (n - 1) / 2) * PAWN_GAP * this.geo.unit, y: p.y };
  }

  /** The pack's own centre piece and corner ornaments; its water and ground colours go into the island itself. */
  private drawEnvironment(
    env: SkinManifest['environment'],
    texture: (id: string) => Texture | undefined,
  ): void {
    for (const c of this.env.removeChildren()) c.destroy();
    if (env === undefined) return;
    const { width, height } = this.app.screen;
    const xs = this.geo.road.map((p) => p.x);
    const ys = this.geo.road.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const centre = texture(env.centre);
    if (centre !== undefined) {
      const s = new Sprite(centre);
      s.label = 'env-centre';
      s.anchor.set(0.5, 0.75);
      s.width = (x1 - x0) * 0.32;
      s.scale.y = s.scale.x;
      s.position.set((x0 + x1) / 2, (y0 + y1) / 2 + (y1 - y0) * 0.08);
      this.env.addChild(s);
    }
    const ornament = texture(env.ornament);
    if (ornament !== undefined) {
      const spots: readonly (readonly [number, number])[] = [
        [0.07, 0.08],
        [0.9, 0.1],
        [0.06, 0.9],
        [0.92, 0.9],
      ];
      for (const [fx, fy] of spots) {
        const o = new Sprite(ornament);
        o.label = 'env-ornament';
        o.anchor.set(0.5);
        o.width = width * 0.07;
        o.scale.y = o.scale.x;
        o.position.set(width * fx, height * fy);
        this.env.addChild(o);
      }
    }
  }

  /** Colour of a cell's group or infrastructure, from the skin when it brings its own; null for corners and events. */
  private cellColor(i: number, groups?: SkinManifest['groups']): number | null {
    const def = this.config.board[i];
    if (def === undefined) return null;
    if (def.kind === 'property') {
      return groups !== undefined
        ? hexNumber(groups[def.group as keyof SkinManifest['groups']].color)
        : colorNumber(`group-${def.group.toLowerCase()}`);
    }
    return def.kind === 'infra' ? colorNumber('infra') : null;
  }

  /** Water, the island with its cliff, the plaza and a tile per cell, far tiles first. */
  private drawBase(
    g: Graphics,
    groups?: SkinManifest['groups'],
    env?: SkinManifest['environment'],
  ): void {
    const geo = this.geo;
    const u = geo.unit;
    const { width, height } = this.app.screen;
    const water = env === undefined ? colorNumber('island-water') : hexNumber(env.water);
    const pal: Palette = {
      water,
      deep:
        env === undefined ? colorNumber('island-water-deep') : mix(water, colorNumber('ink'), 0.82),
      sand: env === undefined ? colorNumber('island-sand') : hexNumber(env.shore),
      cliff: colorNumber('island-cliff'),
      plaza: env === undefined ? colorNumber('road') : hexNumber(env.ground),
      meadow: colorNumber('island-meadow'),
    };
    // Past the canvas edges too: the zoomed camera never shows the page behind the water.
    g.rect(-width, -height, width * 3, height * 3).fill({ color: pal.water });
    const ripple = mix(colorNumber('card'), pal.water, 0.45);
    for (let k = 0; k < 9; k++) {
      const x = ((k * 137) % width) * 1;
      const y = (k * 89 + 40) % height;
      g.moveTo(x, y)
        .quadraticCurveTo(x + 4 * u, y - 3 * u, x + 8 * u, y)
        .quadraticCurveTo(x + 12 * u, y + 3 * u, x + 16 * u, y)
        .stroke({ width: Math.max(1, 0.8 * u), color: ripple, cap: 'round' });
    }
    g.poly(flat(geo.shadow), true).fill({ color: pal.deep, alpha: 0.35 });
    g.poly(flat(geo.cliff), true).fill({ color: mix(pal.cliff, colorNumber('ink'), 0.8) });
    g.poly(flat(geo.shore), true)
      .fill({ color: pal.sand })
      .stroke({ width: Math.max(1, 0.6 * u), color: pal.cliff, join: 'round' });
    g.poly(flat(geo.band), true).fill({ color: mix(pal.sand, pal.cliff, 0.8) });
    g.poly(flat(geo.plaza), true)
      .fill({ color: pal.plaza })
      .stroke({ width: Math.max(1, 0.4 * u), color: mix(pal.sand, pal.cliff, 0.5) });
    if (env === undefined) {
      // Meadow tufts along the plaza's edge; the middle stays sand (not a green board).
      for (let k = 0; k < geo.plaza.length; k += 9) {
        const p = geo.plaza[k] as Point;
        g.ellipse(p.x, p.y, 7 * u, 3.5 * u).fill({ color: pal.meadow, alpha: 0.75 });
      }
      this.drawPlaza(g, pal);
    }
    const side = colorNumber('road-edge');
    const top = colorNumber('road');
    for (const i of geo.order) {
      const quad = geo.tiles[i] as Quad;
      const feet = geo.tileFeet[i] as Quad;
      for (let a = 0; a < 4; a++) {
        const b = (a + 1) % 4;
        g.poly(
          flat([quad[a] as Point, quad[b] as Point, feet[b] as Point, feet[a] as Point]),
          true,
        ).fill({
          color: side,
        });
      }
      const color = this.cellColor(i, groups);
      g.poly(flat(quad), true)
        .fill({ color: color === null ? top : mix(color, top, 0.14) })
        .stroke({
          width: color === null ? Math.max(1, 0.5 * u) : Math.max(1.6, 0.8 * u),
          color: color ?? side,
          join: 'round',
        });
    }
  }

  /** The fair plaza of the base board: a well and three tents (B01); no deck and no dice lie on the board. */
  private drawPlaza(g: Graphics, pal: Palette): void {
    const { x, y } = this.geo.centre;
    const u = this.geo.unit;
    const wood = colorNumber('line-strong');
    g.ellipse(x, y + 6 * u, 46 * u, 24 * u)
      .fill({ color: pal.sand })
      .stroke({ width: Math.max(1, 0.5 * u), color: pal.cliff });
    const tents: readonly (readonly [number, number, string])[] = [
      [-26, -2, 'honey'],
      [24, -4, 'primary'],
      [0, 14, 'honey'],
    ];
    const well = (): void => {
      g.ellipse(x, y + 4 * u, 7 * u, 3.6 * u).fill({ color: wood });
      g.ellipse(x, y + 2.4 * u, 5 * u, 2.4 * u).fill({ color: pal.deep });
      g.moveTo(x - 6 * u, y + 2 * u)
        .lineTo(x - 6 * u, y - 8 * u)
        .moveTo(x + 6 * u, y + 2 * u)
        .lineTo(x + 6 * u, y - 8 * u)
        .stroke({ width: Math.max(1, 1.2 * u), color: wood });
      g.poly([x - 8 * u, y - 8 * u, x, y - 13 * u, x + 8 * u, y - 8 * u], true).fill({
        color: colorNumber('primary'),
      });
    };
    const tent = (ox: number, oy: number, roof: string): void => {
      const x0 = x + ox * u;
      const y0 = y + oy * u;
      const w = 8 * u;
      g.rect(x0 - w, y0 - 5 * u, 2 * w, 5 * u)
        .fill({ color: colorNumber('card') })
        .stroke({ width: Math.max(0.8, 0.3 * u), color: wood });
      g.poly([x0 - w - 1.5 * u, y0 - 5 * u, x0, y0 - 11 * u, x0 + w + 1.5 * u, y0 - 5 * u], true)
        .fill({ color: colorNumber(roof) })
        .stroke({ width: Math.max(0.8, 0.3 * u), color: wood });
    };
    // Far to near, so a nearer tent overlaps the well.
    for (const [ox, oy, roof] of tents.slice(0, 2)) tent(ox, oy, roof);
    well();
    const near = tents[2];
    if (near !== undefined) tent(near[0], near[1], near[2]);
  }

  /** An icon on every cell that has no building of its own: corners, events, taxes; all cells before a pack loads. */
  private drawIcons(): void {
    for (const c of this.icons.removeChildren()) c.destroy();
    const size = 9 * this.geo.unit;
    let infra = 0;
    this.config.board.forEach((def, i) => {
      const nth = def.kind === 'infra' ? infra++ : 0;
      const built = this.diorama !== null && (def.kind === 'property' || def.kind === 'infra');
      if (built) return;
      const name = cellIcon(
        def.kind,
        def.kind === 'property' ? def.group : null,
        nth,
        this.skin?.id,
      );
      const color = this.cellColor(
        i,
        this.skin === null ? undefined : (skinGroups(this.skin) ?? undefined),
      );
      const icon = new Graphics().svg(iconSvg(name, color ?? colorNumber('infra')));
      const p = this.cellCenter(i);
      icon.scale.set(size / 24);
      icon.position.set(p.x - size / 2, p.y - size / 2);
      this.icons.addChild(icon);
    });
  }

  private drawMarks(c: CellView): void {
    const g = this.marks;
    const p = this.cellCenter(c.index);
    const u = this.geo.unit;
    if (c.mortgaged) {
      // Mortgage: graphite hatching across the tile (Z18), not color alone.
      const q = this.geo.tiles[c.index] as Quad;
      const at = (a: Point, b: Point, t: number): Point => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
      for (let k = 1; k < 6; k++) {
        const from = at(q[0], q[1], k / 6);
        const to = at(q[3], q[2], k / 6);
        g.moveTo(from.x, from.y)
          .lineTo(to.x, to.y)
          .stroke({ width: Math.max(1.4, 0.7 * u), color: colorNumber('ink'), alpha: 0.8 });
      }
    }
    for (let l = 0; l < c.level; l++) {
      // Level marks: 1–3 dots on the tile's near edge.
      g.circle(p.x - 8 + l * 8, p.y + 5 * u, 3)
        .fill({ color: colorNumber('ink') })
        .stroke({ width: 1, color: colorNumber('focus-inner') });
    }
    if (c.owner !== null) {
      const ox = p.x + 4 * u;
      const oy = p.y - 30;
      const s = FLAG_SCALE;
      const ink = colorNumber('ink');
      const halo = colorNumber('focus-inner');
      g.moveTo(ox + s, oy)
        .lineTo(ox + s, oy + 11 * s)
        .stroke({ width: 4, color: halo })
        .moveTo(ox + s, oy)
        .lineTo(ox + s, oy + 11 * s)
        .stroke({ width: 1.6, color: ink });
      const shape = flagShape(c.owner).flatMap((q) => [ox + q.x * s, oy + q.y * s]);
      g.poly(shape, true)
        .fill({ color: colorNumber(`player-${c.owner}`) })
        .stroke({ width: 1.4, color: ink });
    }
  }

  /** A pawn figurine on a base in the player's colour (B01, D182), its feet at the origin. */
  private token(player: number): Graphics {
    let g = this.tokens.get(player);
    if (g === undefined) {
      const s = this.geo.unit * PAWN;
      const fill = colorNumber(`player-${player}`);
      const ink = { width: Math.max(1, 0.45 * s), color: colorNumber('ink') };
      g = new Graphics()
        .ellipse(0, 0, 5 * s, 2.6 * s)
        .fill({ color: fill })
        .stroke(ink)
        .moveTo(-3.2 * s, -1 * s)
        .quadraticCurveTo(-3.6 * s, -10 * s, 0, -11 * s)
        .quadraticCurveTo(3.6 * s, -10 * s, 3.2 * s, -1 * s)
        .closePath()
        .fill({ color: fill })
        .stroke(ink)
        .circle(0, -13.5 * s, 3.2 * s)
        .fill({ color: fill })
        .stroke(ink)
        .ellipse(-1.1 * s, -14.6 * s, 1 * s, 0.7 * s)
        .fill({ color: colorNumber('focus-inner'), alpha: 0.6 });
      g.label = `token-${player}`;
      this.tokens.set(player, g);
      this.tokenLayer.addChild(g);
    }
    return g;
  }
}
