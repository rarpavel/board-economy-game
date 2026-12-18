/**
 * Grey PixiJS board (#49): the closed path, 32 cells with group borders, owner flags, level marks, mortgage stroke and
 * player tokens, all colors from design tokens. No art. Marks follow the server state at once; tokens follow the event
 * queue (#50), which never holds the server back (Z23). Token hops are motion timelines (#88); the ticker that steps
 * them belongs to the motion queue, which runs it only while something plays.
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
import { boardGeometry, forwardPath, type BoardGeometry, type Point } from './path.ts';
import { DIE_PX, SUM_FONT_PX } from './sizes.ts';

/** Flag ≥ 13 px tall even when the 600 px canvas is shown at 360 px (Z18): 11 × 2 × 0.6. */
const FLAG_SCALE = 2;
const TOKEN_R = 9;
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
  private readonly geo: BoardGeometry;
  private readonly marks = new Graphics();
  /** The skin's water, ground, shore, centre and ornaments under everything (issue 117, Z19); empty without them. */
  private readonly env = new Container();
  /** Road and cell rings; redrawn in the skin's group colours when a pack with its own board attaches (issue 117). */
  private readonly base = new Graphics();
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
    this.geo = boardGeometry(width, height, 40);
    this.camera = new Camera({ width, height });
    this.drawBase(this.base);
    this.world.addChild(this.env, this.base, this.marks, this.tokenLayer);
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
    for (let i = 0; i < this.geo.cells.length; i++) {
      const p = this.cellCenter(i);
      const label = new Text({
        text: String(i),
        style: { fontSize: 11, fill: colorNumber('ink-muted'), fontFamily: 'system-ui' },
      });
      label.anchor.set(0.5);
      label.position.set(p.x, p.y + 16);
      this.world.addChild(label);
    }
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
    this.base.clear();
    this.drawBase(this.base, skinGroups(skin) ?? undefined);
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
    const spread = (k - (n - 1) / 2) * (TOKEN_R * 1.4);
    return { x: p.x + spread, y: p.y - TOKEN_R };
  }

  /** Water to the canvas edges (and past them for the zoomed camera), ground inside the road, a shore band on it. */
  private drawEnvironment(
    env: SkinManifest['environment'],
    texture: (id: string) => Texture | undefined,
  ): void {
    for (const c of this.env.removeChildren()) c.destroy();
    if (env === undefined) return;
    const { width, height } = this.app.screen;
    const flat = this.geo.road.flatMap((p) => [p.x, p.y]);
    const g = new Graphics()
      .rect(-width, -height, width * 3, height * 3)
      .fill({ color: hexNumber(env.water) })
      .poly(flat, true)
      .fill({ color: hexNumber(env.ground) })
      .poly(flat, true)
      .stroke({ width: 64, color: hexNumber(env.shore), join: 'round' });
    this.env.addChild(g);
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

  /** Road and cells; property rings take the skin's group colour when one is given, the design token otherwise. */
  private drawBase(g: Graphics, groups?: SkinManifest['groups']): void {
    const road = this.geo.road;
    const flat = road.flatMap((p) => [p.x, p.y]);
    g.poly(flat, true).stroke({ width: 26, color: colorNumber('road-edge'), join: 'round' });
    g.poly(flat, true).stroke({ width: 22, color: colorNumber('road'), join: 'round' });
    const cells = this.config.board;
    for (let i = 0; i < cells.length; i++) {
      const def = cells[i];
      if (def === undefined) continue;
      const p = this.cellCenter(i);
      const corner = ['start', 'jail', 'fair', 'goToJail'].includes(def.kind);
      const r = corner ? 13 : 10;
      const border =
        def.kind === 'property'
          ? groups !== undefined
            ? hexNumber(groups[def.group as keyof SkinManifest['groups']].color)
            : colorNumber(`group-${def.group.toLowerCase()}`)
          : def.kind === 'infra'
            ? colorNumber('infra')
            : colorNumber('line-strong');
      g.circle(p.x, p.y, r)
        .fill({ color: colorNumber(corner ? 'surface-2' : 'card') })
        .stroke({ width: def.kind === 'property' || def.kind === 'infra' ? 4 : 2, color: border });
    }
  }

  private drawMarks(c: CellView): void {
    const g = this.marks;
    const p = this.cellCenter(c.index);
    if (c.mortgaged) {
      // Mortgage: a graphite stroke across the cell (Z18), not color alone.
      g.moveTo(p.x - 9, p.y + 9)
        .lineTo(p.x + 9, p.y - 9)
        .stroke({ width: 3, color: colorNumber('ink') });
    }
    for (let l = 0; l < c.level; l++) {
      // Level marks: 1–3 dots under the cell.
      g.circle(p.x - 8 + l * 8, p.y + 26, 3)
        .fill({ color: colorNumber('ink') })
        .stroke({ width: 1, color: colorNumber('focus-inner') });
    }
    if (c.owner !== null) {
      const ox = p.x + 10;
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

  private token(player: number): Graphics {
    let g = this.tokens.get(player);
    if (g === undefined) {
      g = new Graphics()
        .circle(0, 0, TOKEN_R)
        .fill({ color: colorNumber(`player-${player}`) })
        .stroke({ width: 2, color: colorNumber('ink') });
      g.label = `token-${player}`;
      this.tokens.set(player, g);
      this.tokenLayer.addChild(g);
    }
    return g;
  }
}
