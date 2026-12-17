/**
 * Grey PixiJS board (#49): the closed path, 32 cells with group borders, owner flags, level marks, mortgage stroke and
 * player tokens, all colors from design tokens. No art. Marks follow the server state at once; tokens follow the event
 * queue (#50), which never holds the server back (Z23). Token hops are motion timelines (#88); the ticker that steps
 * them belongs to the motion queue, which runs it only while something plays.
 */
import { Container, Graphics, Text, type Application } from 'pixi.js';
import { dropMotionOf, hopAlong, stopMotionOf, type Playing } from '../motion/hop.ts';
import { colorNumber } from '../design/tokens.ts';
import { flagShape } from './flags.ts';
import { boardModel, type CellView, type Config, type State } from './model.ts';
import { boardGeometry, forwardPath, type BoardGeometry, type Point } from './path.ts';

/** Flag ≥ 13 px tall even when the 600 px canvas is shown at 360 px (Z18): 11 × 2 × 0.6. */
const FLAG_SCALE = 2;
const TOKEN_R = 9;

export class BoardView {
  private readonly app: Application;
  private readonly config: Config;
  private readonly geo: BoardGeometry;
  private readonly marks = new Graphics();
  private readonly tokens = new Map<number, Graphics>();
  private readonly tokenLayer = new Container();
  /** Where each token stands or lands. */
  private readonly spots = new Map<number, Point>();

  constructor(app: Application, config: Config) {
    this.app = app;
    this.config = config;
    this.geo = boardGeometry(app.screen.width, app.screen.height, 40);
    const base = new Graphics();
    this.drawBase(base);
    app.stage.addChild(base, this.marks, this.tokenLayer);
    for (let i = 0; i < this.geo.cells.length; i++) {
      const p = this.cellCenter(i);
      const label = new Text({
        text: String(i),
        style: { fontSize: 11, fill: colorNumber('ink-muted'), fontFamily: 'system-ui' },
      });
      label.anchor.set(0.5);
      label.position.set(p.x, p.y + 16);
      app.stage.addChild(label);
    }
    // The app does not auto-start its ticker (pixiApp.ts): draw now, then on change or while motion plays.
    app.render();
  }

  /** Drops the tokens' motion; safe after the app was destroyed. */
  destroy(): void {
    for (const g of this.tokens.values()) dropMotionOf(g);
  }

  /** Draws the current stage once, unless the running ticker draws the next frame anyway. */
  private redraw(): void {
    if (!this.app.ticker.started) this.app.render();
  }

  /** Owners, levels and mortgages of `state`, at once (public state comes from the server, not the queue). */
  render(state: State): void {
    this.marks.clear();
    for (const c of boardModel(state, this.config)) this.drawMarks(c);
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
      g.visible = true;
    }
    for (const [player, g] of this.tokens) if (!this.spots.has(player)) g.visible = false;
    this.redraw();
  }

  /**
   * Hops a token forward from `from` to `to` in `durationMs` (#88), then lands it on `to` with a squash when `landing`
   * is set. The next placeTokens or hop of the same token cuts it short. The caller's frame source must be running.
   */
  hop(player: number, from: number, to: number, durationMs: number, landing = true): Playing {
    const g = this.token(player);
    g.visible = true;
    const path = forwardPath(from, to);
    const land = this.tokenSpot(to, 0, 1);
    const start = this.spots.get(player) ?? this.tokenSpot(from, 0, 1);
    this.spots.set(player, land);
    const points = [
      start,
      ...path.slice(1, -1).map((c) => this.tokenSpot(c, 0, 1)),
      ...(path.length > 1 ? [land] : []),
    ];
    const playing = hopAlong(g, points.length > 1 ? points : [land], durationMs, landing);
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

  private drawBase(g: Graphics): void {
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
          ? colorNumber(`group-${def.group.toLowerCase()}`)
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
