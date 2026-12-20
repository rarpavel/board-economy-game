/**
 * Cell names on the island (island fix plan I-L1, audit A1 C1/H2). Each name sits on the shore right next to its own
 * tile, with a dot in its group's colour, and keeps one size on screen whatever the camera does: the layer lives in
 * the world (under buildings and tokens, so it never covers them) but every name is scaled back by the camera's zoom.
 * Names that would overlap a nearer one or leave the canvas are hidden, so a zoomed camera shows the names in frame.
 * Events and taxes have no name: their icons say enough. The placement is pure numbers, unit-tested without WebGL.
 */
import { BitmapFontManager, BitmapText, Cache, Container, Graphics } from 'pixi.js';
import { colorNumber, fontFamilies } from '../design/tokens.ts';
import type { IslandGeometry } from './island.ts';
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
 * took that spot; one that finds no free spot inside the view is hidden (null). `boxes` come in priority order.
 */
export function placeLabels(
  boxes: readonly LabelBox[],
  t: Transform,
  view: Size,
  display: number,
): Map<number, Placed | null> {
  const placed: Placed[] = [];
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
    // Next to the edge first; where a neighbour took that spot, a little further out or slid along the shore.
    const step = h + gap;
    const tries = [
      at(0, 0),
      at(step, 0),
      at(0, step),
      at(0, -step),
      at(step, step),
      at(step, -step),
    ];
    const fits = (p: Placed): boolean =>
      p.x >= 0 &&
      p.y >= 0 &&
      p.x + w <= view.width &&
      p.y + h <= view.height &&
      placed.every(
        (o) =>
          p.x + w + gap <= o.x ||
          o.x + o.w + gap <= p.x ||
          p.y + h + gap <= o.y ||
          o.y + o.h + gap <= p.y,
      );
    const spot = tries.find(fits) ?? null;
    if (spot !== null) placed.push(spot);
    out.set(b.cell, spot);
  }
  return out;
}

/** Width of a name's pill in CSS px, for a text `textW` CSS px wide, with or without the group dot. */
export function pillWidth(textW: number, dot: boolean): number {
  return Math.ceil(textW + 2 * PAD_X + (dot ? DOT + DOT_GAP : 0));
}

interface Item {
  readonly box: LabelBox;
  readonly node: Container;
  /** Cells first in the contest for space: properties and infrastructure before corners. */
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
  private items: Item[] = [];
  private cells: readonly LabelCell[] = [];
  private pixelRatio = 1;
  private geo: IslandGeometry;

  constructor(geo: IslandGeometry) {
    this.geo = geo;
    this.container.label = 'names';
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
    this.container.visible = shown;
    if (!shown) return;
    const spots = placeLabels(
      this.items.map((i) => i.box),
      t,
      view,
      display,
    );
    // Canvas px to world units, and CSS px (the node's own units) to world units.
    const s = 1 / (display * t.scale);
    for (const { box, node } of this.items) {
      const p = spots.get(box.cell);
      node.visible = p != null;
      if (p == null) continue;
      node.scale.set(s);
      node.position.set((p.x - t.x) / t.scale, (p.y - t.y) / t.scale);
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  private build(): void {
    for (const c of this.container.removeChildren()) c.destroy({ children: true });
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
      this.container.addChild(node);
      items.push({ box: { cell: i, anchor, w, h }, node, rank: cell.color === null ? 1 : 0 });
    });
    this.items = items.sort((a, b) => a.rank - b.rank || a.box.cell - b.box.cell);
  }
}
