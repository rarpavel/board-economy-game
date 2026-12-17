/**
 * Grey PixiJS board (#49): the closed path, 32 cells with group borders, owner flags, level marks, mortgage stroke and
 * player tokens, all colors from design tokens. No art. Marks follow the server state at once; tokens follow the event
 * queue (#50), which never holds the server back (Z23).
 */
import { Container, Graphics, Text, type Application, type Texture, type Ticker } from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { colorNumber } from '../design/tokens.ts';
import { DioramaLayer } from './diorama.ts';
import { flagShape } from './flags.ts';
import { boardModel, type CellView, type Config, type State } from './model.ts';
import { boardGeometry, forwardPath, type BoardGeometry, type Point } from './path.ts';

/** Flag ≥ 13 px tall even when the 600 px canvas is shown at 360 px (Z18): 11 × 2 × 0.6. */
const FLAG_SCALE = 2;
const TOKEN_R = 9;

interface Hop {
  readonly path: readonly number[];
  readonly msPerCell: number;
  elapsed: number;
}

export class BoardView {
  private readonly app: Application;
  private readonly config: Config;
  private readonly geo: BoardGeometry;
  private readonly marks = new Graphics();
  private readonly tokens = new Map<number, Graphics>();
  private readonly tokenLayer = new Container();
  private readonly hops = new Map<number, Hop>();
  /** Where render() put each token; a finished hop lands there. */
  private readonly spots = new Map<number, Point>();
  /** Skin-driven buildings over the grey marks (#79); null while no verified pack is loaded. */
  private diorama: DioramaLayer | null = null;
  private levels: readonly (0 | 1 | 2 | 3)[] = [];
  private readonly tick = (t: Ticker): void => {
    this.step(t.deltaMS);
    this.stopWhenIdle();
  };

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
    // The app does not auto-start its ticker (pixiApp.ts): draw now, then on change or while tokens hop.
    app.ticker.add(this.tick);
    app.render();
  }

  destroy(): void {
    this.app.ticker.remove(this.tick);
    this.app.ticker.stop();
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

  /** Shows the buildings of a verified skin pack (#79) over the same board model; the grey marks stay. */
  attachSkin(skin: SkinManifest, texture: (id: string) => Texture | undefined): void {
    // Textures belong to the loaded pack, not to the layer: destroy the sprites only.
    this.diorama?.world.destroy({ children: true });
    this.diorama = new DioramaLayer(this.config, skin, (i) => this.cellCenter(i), texture);
    this.app.stage.addChildAt(this.diorama.world, this.app.stage.getChildIndex(this.tokenLayer));
    this.diorama.setLevels(this.levels);
    this.redraw();
  }

  /** UPGRADE_BUILT / UPGRADE_SOLD from the event queue: the building grows or shrinks over `durationMs`. */
  changeLevel(cell: number, from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3, durationMs: number): void {
    if (this.diorama === null) return;
    this.diorama.change(cell, from, to, durationMs);
    if (this.diorama.busy) this.app.ticker.start();
    else this.redraw();
  }

  /** Puts every token on its cell (players not in the map leave the board); running hops are cut short. */
  placeTokens(positions: ReadonlyMap<number, number>): void {
    this.hops.clear();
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
    this.stopWhenIdle();
    this.redraw();
  }

  /**
   * Animates a token forward from `from` to `to` over `durationMs`, then lands it on `to`. The next placeTokens or
   * hop of the same token cuts it short.
   */
  hop(player: number, from: number, to: number, durationMs: number): void {
    const g = this.token(player);
    g.visible = true;
    const path = forwardPath(from, to);
    const land = this.tokenSpot(to, 0, 1);
    this.spots.set(player, land);
    if (path.length < 2 || durationMs <= 0) {
      this.hops.delete(player);
      g.position.set(land.x, land.y);
      this.redraw();
      return;
    }
    this.hops.set(player, { path, elapsed: 0, msPerCell: durationMs / (path.length - 1) });
    this.step(0);
    this.app.ticker.start();
  }

  /** With no token hopping the ticker stops; the frame being drawn still shows where the tokens landed. */
  private stopWhenIdle(): void {
    if (this.hops.size === 0 && this.diorama?.busy !== true && this.app.ticker.started) {
      this.app.ticker.stop();
      this.app.render();
    }
  }

  private step(dt: number): void {
    this.diorama?.step(dt);
    for (const [player, hop] of this.hops) {
      const g = this.tokens.get(player);
      if (g === undefined) continue;
      hop.elapsed += dt;
      const legs = hop.path.length - 1;
      const k = Math.min(legs, hop.elapsed / hop.msPerCell);
      if (k >= legs) {
        this.hops.delete(player);
        const spot = this.spots.get(player);
        if (spot !== undefined) g.position.set(spot.x, spot.y);
        continue;
      }
      const leg = Math.floor(k);
      const f = k - leg;
      const a = this.cellCenter(hop.path[leg] ?? 0);
      const b = this.cellCenter(hop.path[leg + 1] ?? 0);
      const lift = Math.sin(Math.PI * f) * 10;
      g.position.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f - TOKEN_R - lift);
    }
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
