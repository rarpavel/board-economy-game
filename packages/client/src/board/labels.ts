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
import { NO_SAFE_AREA, type SafeArea } from '../motion/camera.ts';

/** Type size of a name in CSS px, whatever the zoom (plan I-L1: 11–12). */
export const LABEL_CSS = 12;
/** Pill around a name, in CSS px. */
const PAD_X = 6;
const PILL_H = Math.round(LABEL_CSS * 1.5);
const DOT = 7;
/** A number on its own (a phone's overview, «Ціни»): smaller type in a lower pill. */
const CHIP_CSS = 11;
const CHIP_H = 17;
/** The number's badge inside a pill, in CSS px. */
const BADGE_PAD = 4;
const BADGE_INSET = 2;
const BADGE_GAP = 5;
const DOT_GAP = 4;
/** Room between a tile's edge and its name, and between two names, in CSS px. */
const EDGE_GAP = 3;
const NAME_GAP = 2;
/** A name further than this from its tile edge (CSS px) gets a leader line back to it, this wide. */
const LEADER_FROM = 8;
const LEADER_W = 1.5;
/** The bracket along the tiles of a run of cells that share one number, in CSS px. */
const BRACKET_W = 2.5;
/** How far out from the tiles' edge the bracket runs, in CSS px: clear of the tiles' side faces. */
const BRACKET_OUT = 7;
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
  /**
   * Re-audit r5 i1 L1: the tile's other side, tried when no spot is left on the anchor's side (a sideways phone's zoom
   * buttons stand over the right shore).
   */
  readonly alt?: LabelAnchor;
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
  /** The tile edge point (world units) the name hangs from, where it is not its box's `anchor` (it took `alt`). */
  readonly edge?: Point;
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

/** Re-audit r5 i1 L1: the other side of a cell's tile from `labelAnchor`, facing the other way. */
export function oppositeAnchor(geo: IslandGeometry, cell: number): LabelAnchor | null {
  const a = labelAnchor(geo, cell);
  const q = geo.tiles[cell];
  if (a === null || q === undefined) return null;
  const outer = mid(q[0], q[1]);
  const inner = mid(q[2], q[3]);
  const onOuter = a.edge.x === outer.x && a.edge.y === outer.y;
  return { edge: onOuter ? inner : outer, dir: { x: -a.dir.x, y: -a.dir.y } };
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
 * first; a name goes over a tile only where nothing else is left. `safe` (canvas px along each edge) is covered by
 * the page for good (HUD, rail, side column): the view's edge is where it ends. `onTile` (a zoomed camera, names in
 * full): a name lies on its own tile or right at its edge, off `blocked`, or hides.
 */
export function placeLabels(
  boxes: readonly LabelBox[],
  t: Transform,
  view: Size,
  display: number,
  tiles: readonly Quad[] = [],
  safe: SafeArea = NO_SAFE_AREA,
  blocked: readonly Placed[] = [],
  onTile = false,
  hard: readonly Placed[] = [],
): Map<number, Placed | null> {
  const x0 = safe.left;
  const y0 = safe.top;
  const x1 = view.width - safe.right;
  const y1 = view.height - safe.bottom;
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
  /**
   * Re-audit r2 i2 L6, i1 M7: whether a pill keeps off what stands over the names (the phone's zoom buttons, the
   * tokens), in canvas px.
   */
  const clear = (p: Placed): boolean =>
    blocked.every(
      (o) => p.x + p.w <= o.x || o.x + o.w <= p.x || p.y + p.h <= o.y || o.y + o.h <= p.y,
    );
  /**
   * Re-audit r4 i1 M1: the page's controls over the board (the zoom buttons) are never a name's spot, also for the
   * overview's chips and group names, which otherwise fall back to a spot under them.
   */
  const open = (p: Placed): boolean =>
    hard.every((o) => p.x + p.w <= o.x || o.x + o.w <= p.x || p.y + p.h <= o.y || o.y + o.h <= p.y);
  const out = new Map<number, Placed | null>();
  const k = display > 0 ? 1 / display : 1;
  for (const b of boxes) {
    const w = b.w * k;
    const h = b.h * k;
    const gap = NAME_GAP * k;
    const apart = (p: Placed, o: Placed): boolean =>
      p.x + w + gap <= o.x ||
      o.x + o.w + gap <= p.x ||
      p.y + h + gap <= o.y ||
      o.y + o.h + gap <= p.y;
    const fits = (p: Placed): boolean =>
      p.x >= x0 && p.y >= y0 && p.x + w <= x1 && p.y + h <= y1 && placed.every((o) => apart(p, o));
    // At the canvas edge a name is pushed back in (the outer tiles of the overview sit close to it).
    const clamp = (p: Placed): Placed => ({
      ...p,
      x: Math.min(Math.max(p.x, x0), x1 - w),
      y: Math.min(Math.max(p.y, y0), y1 - h),
    });
    const spotFrom = (anchor: LabelAnchor): Placed | null => {
      const ex = anchor.edge.x * t.scale + t.x;
      const ey = anchor.edge.y * t.scale + t.y;
      const { x: ux, y: uy } = anchor.dir;
      const o = pillOffset(anchor.dir, w, h, EDGE_GAP * k);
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
      // Only a cell in frame keeps its name; one out of frame (a zoomed camera) has none.
      const inFrame = ex >= x0 && ey >= y0 && ex <= x1 && ey <= y1;
      // Pushed in from the edge, a name still stays close enough to its tile to read as its own.
      const near = (p: Placed): boolean =>
        Math.hypot(p.x + w / 2 - ex, p.y + h / 2 - ey) <= w + 4 * step;
      if (!inFrame) return null;
      if (onTile) {
        // Re-audit r3 i1 M3: zoomed in, a name lies on its own tile (on its inner band, in front of the building) or
        // right at its edge, a row further out at most; a name with none of these free hides instead of drifting into
        // a list on the plaza or under a building.
        const own: Placed = {
          x: ex - ux * (h / 2 + EDGE_GAP * k) - w / 2,
          y: ey - uy * (h / 2 + EDGE_GAP * k) - h / 2,
          w,
          h,
        };
        const close = [0, step].flatMap((along) => [0, 1, -1].map((n) => at(along, n * slide)));
        const candidates = [own, ...close, ...close.map(clamp)].filter(
          (p) => fits(p) && clear(p) && open(p),
        );
        return candidates.find((p) => p === own || offTiles(p)) ?? candidates[0] ?? null;
      }
      const spots = [...tries, ...tries.map(clamp)].filter((p) => near(p) && fits(p) && open(p));
      return (
        spots.find((p) => offTiles(p) && clear(p)) ??
        spots.find(offTiles) ??
        spots.find(clear) ??
        spots[0] ??
        null
      );
    };
    let spot = spotFrom(b.anchor);
    // Re-audit r5 i1 L1: a chip with no spot left on its side (the zoom buttons took it) moves to the tile's other side.
    if (spot === null && !onTile && b.alt !== undefined) {
      const other = spotFrom(b.alt);
      spot = other === null ? null : { ...other, edge: b.alt.edge };
    }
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

/**
 * Runs of neighbouring cells of one group (same colour) with the same number, by each of their cells: one chip says
 * them all (round-2 audit, island-1 H2: «40, 40, 40» stood in a column and none read as its own tile's). A cell alone
 * is its own run. Cells in road order; the board's last and first cells are not joined (a corner stands between).
 */
export function chipRuns(cells: readonly LabelCell[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let run: number[] = [];
  const same = (a: LabelCell | undefined, b: LabelCell | undefined): boolean =>
    a?.chip != null &&
    b?.chip != null &&
    a.color !== null &&
    a.color === b.color &&
    a.chip.text === b.chip.text &&
    a.chip.rent === b.chip.rent;
  cells.forEach((cell, i) => {
    if (cell.chip == null) {
      run = [];
      return;
    }
    if (run.length > 0 && same(cells[i - 1], cell)) run.push(i);
    else run = [i];
    out.set(i, run);
  });
  return out;
}

/** Where the one chip of a run hangs: half way between its first and last cell's edges, facing as its middle cell. */
export function runAnchor(geo: IslandGeometry, run: readonly number[]): LabelAnchor | null {
  const first = labelAnchor(geo, run[0] ?? -1);
  const last = labelAnchor(geo, run[run.length - 1] ?? -1);
  const middle = labelAnchor(geo, run[Math.floor((run.length - 1) / 2)] ?? -1);
  if (first === null || last === null || middle === null) return null;
  if (run.length === 1) return first;
  return { edge: mid(first.edge, last.edge), dir: middle.dir };
}

/** Re-audit r5 i1 L1: the run's chip on the tiles' other side, as `runAnchor` with `oppositeAnchor`. */
export function runOppositeAnchor(geo: IslandGeometry, run: readonly number[]): LabelAnchor | null {
  const first = oppositeAnchor(geo, run[0] ?? -1);
  const last = oppositeAnchor(geo, run[run.length - 1] ?? -1);
  const middle = oppositeAnchor(geo, run[Math.floor((run.length - 1) / 2)] ?? -1);
  if (first === null || last === null || middle === null) return null;
  if (run.length === 1) return first;
  return { edge: mid(first.edge, last.edge), dir: middle.dir };
}

/**
 * Re-audit r5 i1 M1: on a board this small (a cell step in CSS px) «Назви» name only the groups that matter now (the
 * viewer's and the picked cell's): six pills did not fit a 640×360 phone's island and stood in its corners.
 */
export const FOCUS_NAMES_BELOW_STEP = 20;

/**
 * The cells whose groups' names show on a small board in «Назви»: those of the runs holding a `focus` cell, or all of
 * them (null) when no focus cell has a group.
 */
export function focusRunCells(
  runs: ReadonlyMap<number, readonly number[]>,
  focus: readonly number[],
): ReadonlySet<number> | null {
  const cells = new Set<number>();
  for (const f of focus) for (const c of runs.get(f) ?? []) cells.add(c);
  return cells.size === 0 ? null : cells;
}

/** A box's `alt` where there is one (exactOptionalPropertyTypes: no `alt: undefined`). */
function alt(a: LabelAnchor | null): { alt?: LabelAnchor } {
  return a === null ? {} : { alt: a };
}

/** A name or a chip, placed as one box. */
interface Tag {
  readonly box: LabelBox;
  readonly node: Container;
}

interface Item {
  /** The name (with its number in «Ціни»), shown while the cells are big enough to tell apart. */
  readonly full: Tag;
  /**
   * «Ціни» on a small board (a phone's overview): the number alone. Neighbouring cells of one group with the same
   * number share one chip, on the first of them (round-2 audit, island-1 H2); the others have none. «Назви»: the
   * group's name, on its first cell.
   */
  readonly chip: Tag | null;
  /** Cells the chip stands for, in road order: this one, or the whole run it heads. */
  readonly run: readonly number[];
  /** Colour of the cell's group (leaders and brackets), null for corners. */
  readonly color: number | null;
  /** Order in the contest for space (`labelRank`). */
  readonly rank: number;
}

/** What a cell's number says: its price while it is free, its rent while it is someone else's (plan I-L2). */
export interface LabelChip {
  readonly text: string;
  readonly rent: boolean;
}

export interface LabelCell {
  readonly name: string;
  /** Cell kind from the config: events and taxes get no name. */
  readonly kind: string;
  /** Colour of the cell's group or infrastructure; null for corners. */
  readonly color: number | null;
  /** Its number, null where there is none (the viewer's own cell, a mortgage, a corner). */
  readonly chip?: LabelChip | null;
  /** Name of the cell's group (properties only): «Назви» on a small board show one per group. */
  readonly group?: string;
}

/**
 * Re-audit r3 i1 M1: the cells of each group by their first cell, in road order, for «Назви» on a small board (the
 * overview of a phone): one group name with a bracket along its tiles instead of nothing at all.
 */
export function groupRuns(cells: readonly LabelCell[]): Map<number, number[]> {
  const byName = new Map<string, number[]>();
  cells.forEach((cell, i) => {
    if (cell.kind !== 'property' || cell.group === undefined || cell.group === '') return;
    const run = byName.get(cell.group);
    if (run === undefined) byName.set(cell.group, [i]);
    else run.push(i);
  });
  const out = new Map<number, number[]>();
  for (const run of byName.values()) for (const c of run) out.set(c, run);
  return out;
}

/**
 * Density of the island's labels (plan I-L2): numbers and names, names only, or nothing. With «Ціни» a board too
 * small for names (a phone's overview) shows the numbers alone, with «Назви» the groups' names (re-audit r3 i1 M1).
 */
export type LabelMode = 'prices' | 'names' | 'clean';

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

/**
 * Re-audit r2 i4 M2: how many label layers draw with each installed font. A font none uses any more is uninstalled:
 * a turn of the phone passes through a sharper font for a moment (up to ×4, a 2048² atlas with mipmaps), which used
 * to stay for the rest of the match.
 */
const fontUsers = new Map<string, number>();

function holdFont(name: string): void {
  fontUsers.set(name, (fontUsers.get(name) ?? 0) + 1);
}

function dropFont(name: string): void {
  const n = (fontUsers.get(name) ?? 0) - 1;
  if (n > 0) {
    fontUsers.set(name, n);
    return;
  }
  fontUsers.delete(name);
  BitmapFontManager.uninstall(name);
}

/** The names' bitmap fonts installed now (a dev hook checks that a turn of the phone leaves one). */
export function nameFontsInstalled(): string[] {
  return [1, 2, 3, 4].map((r) => fontName(r).name).filter((n) => Cache.has(`${n}-bitmap`));
}

/** The names of the 32 cells as one layer of the board's world. */
export class LabelLayer {
  readonly container = new Container();
  /** Thin lines from a name pushed away from its tile back to the tile's edge. */
  private readonly leaders = new Graphics();
  private readonly nodes = new Container();
  private items: Item[] = [];
  /** The runs the items were built with (`chipRuns` or `groupRuns`), by each of their cells. */
  private runs: ReadonlyMap<number, readonly number[]> = new Map();
  private cells: readonly LabelCell[] = [];
  private mode: LabelMode = 'prices';
  private pixelRatio = 1;
  /** The font this layer's names are drawn with (held in `fontUsers`). */
  private font: string | null = null;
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

  /** The density the player picked: names and numbers are built again for it. */
  setMode(mode: LabelMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.build();
  }

  /** A sharper or blurrier screen (the canvas was scaled): names are drawn again only when their font changes. */
  setPixelRatio(pixelRatio: number): void {
    if (fontName(pixelRatio).name === fontName(this.pixelRatio).name) return;
    this.pixelRatio = pixelRatio;
    this.build();
  }

  /**
   * Puts the labels for a camera `t` on a `view` in canvas px. `big` says the cells are big enough to tell apart on
   * screen: names then, on their tiles while `zoomed`; else (a phone's overview) the numbers alone in «Ціни» and the
   * groups' names in «Назви».
   */
  layout(
    t: Transform,
    view: Size,
    display: number,
    big: boolean,
    safe: SafeArea = NO_SAFE_AREA,
    blocked: readonly Placed[] = [],
    zoomed = false,
    hard: readonly Placed[] = [],
    focus: readonly number[] | null = null,
  ): void {
    if (this.container.destroyed) return;
    // Re-audit r5 i1 M1: a small board's «Назви» keep the groups of the `focus` cells only.
    const only =
      !big && focus !== null && this.mode === 'names' ? focusRunCells(this.runs, focus) : null;
    const tagOf = (i: Item): Tag | null =>
      big ? i.full : only !== null && !only.has(i.full.box.cell) ? null : i.chip;
    const tags = this.items.map(tagOf);
    const shown = this.mode !== 'clean';
    this.container.visible = shown;
    for (const i of this.items) {
      i.full.node.visible = false;
      if (i.chip !== null) i.chip.node.visible = false;
    }
    if (!shown) return;
    const live = tags.filter((g): g is Tag => g !== null);
    const spots = placeLabels(
      live.map((g) => g.box),
      t,
      view,
      display,
      this.geo.tiles,
      safe,
      blocked,
      big && zoomed,
      hard,
    );
    // Canvas px to world units, and CSS px (the node's own units) to world units.
    const s = 1 / (display * t.scale);
    const lines = this.leaders.clear();
    const world = (x: number, y: number): Point => ({
      x: (x - t.x) / t.scale,
      y: (y - t.y) / t.scale,
    });
    const ink = colorNumber('ink');
    for (const item of this.items) {
      const tag = tagOf(item);
      if (tag === null) continue;
      const { box, node } = tag;
      const p = spots.get(box.cell);
      node.visible = p != null;
      if (p == null) continue;
      node.scale.set(s);
      const at = world(p.x, p.y);
      node.position.set(at.x, at.y);
      // In the group's colour, so a line says whose tile it leads to (round-2 audit, island-1 H2).
      const color = item.color ?? ink;
      if (!big && item.run.length > 1) {
        // One chip for a run of cells with one number: a bracket along their tiles.
        const edges = item.run.flatMap((c) => {
          const a = labelAnchor(this.geo, c);
          return a === null
            ? []
            : [
                {
                  x: a.edge.x + a.dir.x * BRACKET_OUT * s,
                  y: a.edge.y + a.dir.y * BRACKET_OUT * s,
                },
              ];
        });
        const [first, ...rest] = edges;
        if (first !== undefined) {
          lines.moveTo(first.x, first.y);
          for (const e of rest) lines.lineTo(e.x, e.y);
          lines.stroke({ width: s * BRACKET_W, color, cap: 'round', join: 'round' });
        }
      }
      const edge = p.edge ?? box.anchor.edge;
      const from = leaderStart(
        p,
        edge.x * t.scale + t.x,
        edge.y * t.scale + t.y,
        LEADER_FROM / display,
      );
      if (from !== null) {
        const a = world(from.x, from.y);
        lines
          .moveTo(a.x, a.y)
          .lineTo(edge.x, edge.y)
          .stroke({ width: s * LEADER_W, color, alpha: 0.9, cap: 'round' });
      }
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.useFont(null);
  }

  /** Holds `font` for this layer's names and lets go of the one they used before (its texts are gone by now). */
  private useFont(font: string | null): void {
    if (font === this.font) return;
    if (font !== null) holdFont(font);
    if (this.font !== null) dropFont(this.font);
    this.font = font;
  }

  private build(): void {
    for (const c of this.nodes.removeChildren()) c.destroy({ children: true });
    if (this.mode === 'clean') {
      this.items = [];
      this.runs = new Map();
      return;
    }
    const font = ensureFont(this.pixelRatio);
    this.useFont(font);
    const items: Item[] = [];
    const runs = this.mode === 'prices' ? chipRuns(this.cells) : groupRuns(this.cells);
    this.runs = runs;
    this.cells.forEach((cell, i) => {
      if (cell.name === '' || cell.kind === 'event' || cell.kind === 'tax') return;
      const anchor = labelAnchor(this.geo, i);
      if (anchor === null) return;
      const chip = this.mode === 'prices' ? (cell.chip ?? null) : null;
      const full = this.tag(`name-${i}`, font, cell.name, cell.color, chip, PILL_H);
      const run = runs.get(i) ?? [i];
      const head = run[0] === i;
      // «Ціни»: the number alone; «Назви»: the group's name, on its first cell (re-audit r3 i1 M1).
      const group = this.mode === 'names' && runs.has(i) ? (cell.group ?? '') : '';
      const short = !head
        ? null
        : chip !== null
          ? this.tag(`chip-${i}`, font, '', cell.color, chip, CHIP_H)
          : group !== ''
            ? this.tag(`group-${i}`, font, group, cell.color, null, PILL_H)
            : null;
      items.push({
        full: {
          box: { cell: i, anchor, ...alt(oppositeAnchor(this.geo, i)), w: full.w, h: PILL_H },
          node: full.node,
        },
        chip:
          short === null
            ? null
            : {
                box: {
                  cell: i,
                  anchor: runAnchor(this.geo, run) ?? anchor,
                  ...alt(runOppositeAnchor(this.geo, run)),
                  w: short.w,
                  h: chip !== null ? CHIP_H : PILL_H,
                },
                node: short.node,
              },
        run,
        color: cell.color,
        rank: labelRank(cell.color !== null, anchor),
      });
    });
    this.items = items.sort((a, b) => a.rank - b.rank || a.full.box.cell - b.full.box.cell);
  }

  /**
   * A pill `h` CSS px tall: the group dot, the `name` (none for a chip) and the number in a badge, a free cell's
   * price on honey, a rent to pay on graphite.
   */
  private tag(
    label: string,
    font: string,
    name: string,
    color: number | null,
    chip: LabelChip | null,
    h: number,
  ): { node: Container; w: number } {
    const node = new Container();
    node.label = label;
    node.visible = false;
    this.nodes.addChild(node);
    const pill = new Graphics();
    node.addChild(pill);
    // The pill is drawn last, once its width is known; Graphics keeps the order of its shapes.
    let x = PAD_X + (color === null ? 0 : DOT + DOT_GAP);
    if (name !== '') {
      const text = new BitmapText({
        text: name,
        style: { fontFamily: font, fontSize: LABEL_CSS, fill: colorNumber('ink') },
      });
      text.position.set(x, (h - text.height) / 2);
      node.addChild(text);
      x += text.width + (chip === null ? PAD_X : BADGE_GAP);
    }
    if (chip !== null) {
      const size = name === '' ? CHIP_CSS : LABEL_CSS;
      const num = new BitmapText({
        text: chip.text,
        style: {
          fontFamily: font,
          fontSize: size,
          fill: colorNumber(chip.rent ? 'card' : 'ink'),
        },
      });
      const bw = Math.ceil(num.width + 2 * BADGE_PAD);
      const bh = h - 2 * BADGE_INSET;
      const badge = new Graphics()
        .roundRect(x, BADGE_INSET, bw, bh, bh / 2)
        .fill({ color: colorNumber(chip.rent ? 'ink' : 'honey') });
      num.position.set(x + BADGE_PAD, (h - num.height) / 2);
      node.addChild(badge, num);
      x += bw + BADGE_INSET;
    }
    const w = Math.ceil(x);
    pill.roundRect(0, 0, w, h, h / 2).fill({ color: colorNumber('card'), alpha: 0.92 });
    if (color !== null) {
      pill
        .circle(PAD_X + DOT / 2, h / 2, DOT / 2)
        .fill({ color })
        .stroke({ width: 1, color: colorNumber('ink'), alpha: 0.35 });
    }
    return { node, w };
  }
}
