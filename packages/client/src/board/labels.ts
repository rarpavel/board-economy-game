/**
 * Cell names on the island (island fix plan I-L1, audit A1 C1/H2). Each name sits on the shore right next to its own
 * tile, with a dot in its group's colour, and keeps one size on screen whatever the camera does: the layer lives in
 * the world (under buildings and tokens, so it never covers them) but every name is scaled back by the camera's zoom.
 * Names that would overlap a nearer one or leave the canvas are hidden, so a zoomed camera shows the names in frame.
 * Events and taxes have no name: their icons say enough. The placement is pure numbers, unit-tested without WebGL.
 */
import { BitmapFontManager, BitmapText, Cache, Container, Graphics } from 'pixi.js';
import { colorNumber, fontFamilies } from '../design/tokens.ts';
import { inQuad, type IslandGeometry, type Quad } from './island.ts';
import type { Point } from './path.ts';

/** Type size of a name in CSS px, whatever the zoom (plan I-L1: 11–12). */
export const LABEL_CSS = 12;
/** Pill around a name, in CSS px. */
const PAD_X = 6;
const PILL_H = Math.round(LABEL_CSS * 1.5);
const DOT = 7;
const DOT_GAP = 4;
/** Room between a tile's edge and its name, and between two names, in CSS px. */
const EDGE_GAP = 3;
const NAME_GAP = 2;
/** A name further than this from its tile edge (CSS px) gets a leader line back to it, this wide. */
const LEADER_FROM = 8;
const LEADER_W = 1;
/** A tile whose outer side faces up the screen more than this keeps its name under it, on the inner side. */
const FACING_UP = -0.35;
/** A direction component below this counts as none: the pill is centred on the edge point along that axis. */
const STRAIGHT = 0.4;

export interface Transform {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Where a cell's name hangs: the middle of one tile edge, and the screen direction away from the tile there. */
export interface LabelAnchor {
  readonly edge: Point;
  readonly dir: Point;
}

export interface LabelBox {
  readonly cell: number;
  readonly anchor: LabelAnchor;
  /** Size of the name's pill in CSS px. */
  readonly w: number;
  readonly h: number;
}

/** Top-left corner and size of a placed name, in canvas px. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * The tile edge a cell's name hangs from. Outside the island, on the shore, unless the tile's outer side faces up the
 * screen: there the cell's building rises over the shore, so the name goes under the tile, on its inner side.
 */
export function labelAnchor(geo: IslandGeometry, cell: number): LabelAnchor | null {
  const q = geo.tiles[cell];
  if (q === undefined) return null;
  const outer = mid(q[0], q[1]);
  const inner = mid(q[2], q[3]);
  const dx = outer.x - inner.x;
  const dy = outer.y - inner.y;
  const l = Math.hypot(dx, dy) || 1;
  const out = { x: dx / l, y: dy / l };
  return out.y < FACING_UP
    ? { edge: inner, dir: { x: -out.x, y: -out.y } }
    : { edge: outer, dir: out };
}

/**
 * Offset from the edge point to the centre of a `w` × `h` pill that touches it from the `dir` side: centred under
 * or beside the point when `dir` is nearly straight, else by its nearest corner, so it hugs a tile on a diagonal.
 */
export function pillOffset(dir: Point, w: number, h: number, gap: number): Point {
  const sx = Math.abs(dir.x) < STRAIGHT ? 0 : Math.sign(dir.x);
  const sy = Math.abs(dir.y) < STRAIGHT ? 0 : Math.sign(dir.y);
  return { x: sx * (w / 2 + gap), y: sy * (h / 2 + gap) };
}

/**
 * Places the names for a camera `t` on a `view` (canvas px) where one canvas px is `display` CSS px. Each pill
 * touches its tile edge from outside, or stands a step further out or along the shore where a name placed before it
 * took that spot, pushed back in at the view's edge. A cell out of frame or a name with no free spot left is hidden
 * (null). `boxes` come in priority order. Spots off the `tiles` (where buildings, flags and level marks stand) come
 * first; a name goes over a tile only where nothing else is left.
 */
export function placeLabels(
  boxes: readonly LabelBox[],
  t: Transform,
  view: Size,
  display: number,
  tiles: readonly Quad[] = [],
): Map<number, Placed | null> {
  const placed: Placed[] = [];
  const quads = tiles.map((q) => {
    const s = q.map((p) => ({ x: p.x * t.scale + t.x, y: p.y * t.scale + t.y })) as unknown as Quad;
    const xs = s.map((p) => p.x);
    const ys = s.map((p) => p.y);
    return {
      q: s,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys),
      y1: Math.max(...ys),
    };
  });
  /** Whether a pill keeps its corners and middle off every tile. */
  const offTiles = (p: Placed): boolean =>
    quads.every(
      ({ q, x0, x1, y0, y1 }) =>
        p.x > x1 ||
        p.x + p.w < x0 ||
        p.y > y1 ||
        p.y + p.h < y0 ||
        [
          { x: p.x + 1, y: p.y + 1 },
          { x: p.x + p.w - 1, y: p.y + 1 },
          { x: p.x + 1, y: p.y + p.h - 1 },
          { x: p.x + p.w - 1, y: p.y + p.h - 1 },
          { x: p.x + p.w / 2, y: p.y + p.h / 2 },
        ].every((c) => !inQuad(q, c)),
    );
  const out = new Map<number, Placed | null>();
  const k = display > 0 ? 1 / display : 1;
  for (const b of boxes) {
    const w = b.w * k;
    const h = b.h * k;
    const ex = b.anchor.edge.x * t.scale + t.x;
    const ey = b.anchor.edge.y * t.scale + t.y;
    const { x: ux, y: uy } = b.anchor.dir;
    const gap = NAME_GAP * k;
    const o = pillOffset(b.anchor.dir, w, h, EDGE_GAP * k);
    const at = (along: number, across: number): Placed => ({
      x: ex + o.x + ux * along - uy * across - w / 2,
      y: ey + o.y + uy * along + ux * across - h / 2,
      w,
      h,
    });
    // Next to the edge first; where a neighbour took that spot, up to three rows further out, and half a pill or a
    // whole one along the shore.
    const step = h + gap;
    const slide = (Math.abs(uy) * w + Math.abs(ux) * h) / 2 + gap;
    const tries = [0, step, 2 * step, 3 * step].flatMap((along) =>
      [0, 1, -1, 2, -2, 3, -3].map((n) => at(along, n * slide)),
    );
    const apart = (p: Placed, o: Placed): boolean =>
      p.x + w + gap <= o.x ||
      o.x + o.w + gap <= p.x ||
      p.y + h + gap <= o.y ||
      o.y + o.h + gap <= p.y;
    const fits = (p: Placed): boolean =>
      p.x >= 0 &&
      p.y >= 0 &&
      p.x + w <= view.width &&
      p.y + h <= view.height &&
      placed.every((o) => apart(p, o));
    // At the canvas edge a name is pushed back in (the outer tiles of the overview sit close to it).
    const clamp = (p: Placed): Placed => ({
      ...p,
      x: Math.min(Math.max(p.x, 0), view.width - w),
      y: Math.min(Math.max(p.y, 0), view.height - h),
    });
    // Only a cell in frame keeps its name; one out of frame (a zoomed camera) has none.
    const inFrame = ex >= 0 && ey >= 0 && ex <= view.width && ey <= view.height;
    // Pushed in from the edge, a name still stays close enough to its tile to read as its own.
    const near = (p: Placed): boolean =>
      Math.hypot(p.x + w / 2 - ex, p.y + h / 2 - ey) <= w + 4 * step;
    const spots = [...tries, ...tries.map(clamp)].filter((p) => near(p) && fits(p));
    const spot = inFrame ? (spots.find(offTiles) ?? spots[0] ?? null) : null;
    if (spot !== null) placed.push(spot);
    out.set(b.cell, spot);
  }
  return out;
}

/**
 * Order in the contest for space, lowest first: names hanging under the far tiles (the tightest row, between the
 * tiles and the plaza), then the other properties and infrastructure, then corners (`grouped` false).
 */
export function labelRank(grouped: boolean, anchor: LabelAnchor): number {
  if (!grouped) return 2;
  return anchor.dir.y > 0 && Math.abs(anchor.dir.x) < STRAIGHT ? 0 : 1;
}

/**
 * Where a leader line from a name pushed away from its tile starts: the point of the pill nearest to the tile edge
 * point `(ex, ey)`, or null when the pill is within `min` of it anyway (all in canvas px).
 */
export function leaderStart(p: Placed, ex: number, ey: number, min: number): Point | null {
  const x = Math.min(Math.max(ex, p.x), p.x + p.w);
  const y = Math.min(Math.max(ey, p.y), p.y + p.h);
  return Math.hypot(ex - x, ey - y) > min ? { x, y } : null;
}

/** Width of a name's pill in CSS px, for a text `textW` CSS px wide, with or without the group dot. */
export function pillWidth(textW: number, dot: boolean): number {
  return Math.ceil(textW + 2 * PAD_X + (dot ? DOT + DOT_GAP : 0));
}

interface Item {
  readonly box: LabelBox;
  readonly node: Container;
  /** Order in the contest for space (`labelRank`). */
  readonly rank: number;
}

export interface LabelCell {
  readonly name: string;
  /** Cell kind from the config: events and taxes get no name. */
  readonly kind: string;
  /** Colour of the cell's group or infrastructure; null for corners. */
  readonly color: number | null;
}

/** Glyph pixels per CSS px a font is installed at, rounded up so a sharper screen takes a new font. */
function fontName(pixelRatio: number): { name: string; resolution: number } {
  const resolution = Math.min(4, Math.max(1, Math.ceil(pixelRatio)));
  return { name: `rl-cell-name-${resolution}`, resolution };
}

function fontFamily(): string {
  return fontFamilies['ui'] ?? 'system-ui';
}

/** One bitmap font for all names (a texture page instead of a texture per name), glyphs added as names need them. */
function ensureFont(pixelRatio: number): string {
  const { name, resolution } = fontName(pixelRatio);
  if (!Cache.has(`${name}-bitmap`)) {
    BitmapFontManager.install({
      name,
      // Glyphs in white: each name tints them (dynamicFill), so one atlas serves any text colour.
      style: { fontFamily: fontFamily(), fontSize: LABEL_CSS, fontWeight: '700', fill: 'white' },
      chars: ' ',
      resolution,
      dynamicFill: true,
    });
  }
  return name;
}

/** The names of the 32 cells as one layer of the board's world. */
export class LabelLayer {
  readonly container = new Container();
  /** Thin lines from a name pushed away from its tile back to the tile's edge. */
  private readonly leaders = new Graphics();
  private readonly nodes = new Container();
  private items: Item[] = [];
  private cells: readonly LabelCell[] = [];
  private pixelRatio = 1;
  private geo: IslandGeometry;

  constructor(geo: IslandGeometry) {
    this.geo = geo;
    this.container.label = 'names';
    this.container.addChild(this.leaders, this.nodes);
  }

  /**
   * Builds the names for `cells`, with glyphs sharp at `pixelRatio` backing px per CSS px of a name. Waits for the brand font
   * once: glyphs drawn in a fallback would stay in the font's texture.
   */
  set(
    cells: readonly LabelCell[],
    geo: IslandGeometry,
    pixelRatio: number,
    onReady: () => void,
  ): void {
    this.cells = cells;
    this.geo = geo;
    this.pixelRatio = pixelRatio;
    this.build();
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    const spec = `700 ${LABEL_CSS}px ${fontFamily()}`;
    if (fonts !== undefined && !fonts.check(spec)) {
      void fonts.load(spec).then(
        () => {
          if (this.container.destroyed) return;
          BitmapFontManager.uninstall(fontName(this.pixelRatio).name);
          this.build();
          onReady();
        },
        () => undefined,
      );
    }
  }

  /** A sharper or blurrier screen (the canvas was scaled): names are drawn again only when their font changes. */
  setPixelRatio(pixelRatio: number): void {
    if (fontName(pixelRatio).name === fontName(this.pixelRatio).name) return;
    this.pixelRatio = pixelRatio;
    this.build();
  }

  /** Puts the names for a camera `t` on a `view` in canvas px; `shown` false hides them all. */
  layout(t: Transform, view: Size, display: number, shown: boolean): void {
    if (this.container.destroyed) return;
    this.container.visible = shown;
    if (!shown) return;
    const spots = placeLabels(
      this.items.map((i) => i.box),
      t,
      view,
      display,
      this.geo.tiles,
    );
    // Canvas px to world units, and CSS px (the node's own units) to world units.
    const s = 1 / (display * t.scale);
    const lines = this.leaders.clear();
    const world = (x: number, y: number): Point => ({
      x: (x - t.x) / t.scale,
      y: (y - t.y) / t.scale,
    });
    for (const { box, node } of this.items) {
      const p = spots.get(box.cell);
      node.visible = p != null;
      if (p == null) continue;
      node.scale.set(s);
      const at = world(p.x, p.y);
      node.position.set(at.x, at.y);
      const edge = box.anchor.edge;
      const from = leaderStart(
        p,
        edge.x * t.scale + t.x,
        edge.y * t.scale + t.y,
        LEADER_FROM / display,
      );
      if (from !== null) {
        const a = world(from.x, from.y);
        lines.moveTo(a.x, a.y).lineTo(edge.x, edge.y);
      }
    }
    lines.stroke({ width: s * LEADER_W, color: colorNumber('ink'), alpha: 0.45 });
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  private build(): void {
    for (const c of this.nodes.removeChildren()) c.destroy({ children: true });
    const font = ensureFont(this.pixelRatio);
    const items: Item[] = [];
    this.cells.forEach((cell, i) => {
      if (cell.name === '' || cell.kind === 'event' || cell.kind === 'tax') return;
      const anchor = labelAnchor(this.geo, i);
      if (anchor === null) return;
      const text = new BitmapText({
        text: cell.name,
        style: { fontFamily: font, fontSize: LABEL_CSS, fill: colorNumber('ink') },
      });
      const dot = cell.color !== null;
      const w = pillWidth(text.width, dot);
      const h = PILL_H;
      const pill = new Graphics()
        .roundRect(0, 0, w, h, h / 2)
        .fill({ color: colorNumber('card'), alpha: 0.92 });
      if (cell.color !== null) {
        pill
          .circle(PAD_X + DOT / 2, h / 2, DOT / 2)
          .fill({ color: cell.color })
          .stroke({ width: 1, color: colorNumber('ink'), alpha: 0.35 });
      }
      text.position.set(PAD_X + (dot ? DOT + DOT_GAP : 0), (h - text.height) / 2);
      const node = new Container();
      node.label = `name-${i}`;
      node.addChild(pill, text);
      node.visible = false;
      this.nodes.addChild(node);
      items.push({
        box: { cell: i, anchor, w, h },
        node,
        rank: labelRank(cell.color !== null, anchor),
      });
    });
    this.items = items.sort((a, b) => a.rank - b.rank || a.box.cell - b.box.cell);
  }
}
