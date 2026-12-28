/**
 * The tiles of the island (plan I-T1, island audit C2 and M8): a band of the group's colour on the tile's outer edge
 * with the group's sign in it, a narrower strip of it on the inner edge, the rest of the tile tinted with the same colour, the tiles of one group joined and a
 * strip of sand between groups. Corners, events and taxes each have their own tone. The geometry is pure numbers
 * (`tileShapes`), unit-tested without WebGL; `drawTiles` and `drawBandSigns` paint it into the cached island.
 */
import { Container, Graphics } from 'pixi.js';
import { GROUP_IDS, type SkinManifest } from '@rollisle/skins';
import { colorNumber } from '../design/tokens.ts';
import { hexNumber } from '../skin/palette.ts';
import { faceLight, mix, shade } from './atmosphere.ts';
import { cellIcon, iconSvg } from './icons.ts';
import type { IslandGeometry, Quad } from './island.ts';
import type { Config } from './model.ts';
import type { Point } from './path.ts';
import { ownerStrip } from './ownership.ts';
import { separated } from './tileColors.ts';

type CellDef = Config['board'][number];

/** Share of the tile's depth (outer edge to inner edge) the group band takes. */
export const BAND_DEPTH = 0.28;
/** Share of the tile's top the group colour tints (the rest is the road's cream). */
const TINT = 0.36;
/** Extra sand between tiles that are not of one group, as a share of the tile's length along the road. */
const GROUP_GAP = 0.06;
/** The sign's size as a share of the band's depth on screen, and its smallest size in canvas px. */
const SIGN = 1.1;
const SIGN_MIN = 4;
/** Where the sign sits along the band (0 start, 1 end): off the middle, which the level marks keep. */
export const SIGN_AT = 0.22;

/** Kind of tile for its tone: a group's object, infrastructure, a corner, an event or a tax. */
export type TileKind = 'group' | 'infra' | 'corner' | 'event' | 'tax';

export function tileKind(def: CellDef): TileKind {
  if (def.kind === 'property') return 'group';
  if (def.kind === 'infra') return 'infra';
  if (def.kind === 'event') return 'event';
  if (def.kind === 'tax') return 'tax';
  return 'corner';
}

/** Whether `a` and `b` are objects of one group: their tiles touch. */
function joined(a: CellDef | undefined, b: CellDef | undefined): boolean {
  return a?.kind === 'property' && b?.kind === 'property' && a.group === b.group;
}

/** `t` of the way from `a` to `b`. */
function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function mid(a: Point, b: Point): Point {
  return lerp(a, b, 0.5);
}

export interface TileShape {
  /** Top face, corners as in `IslandGeometry.tiles` (outer start, outer end, inner end, inner start). */
  readonly top: Quad;
  /** The same corners on the sand. */
  readonly feet: Quad;
  /** The group band on the outer edge of the top face; null for corners, events and taxes. */
  readonly band: Quad | null;
}

/**
 * Painted shape of each tile: tiles of one group meet half way across their gap, every other neighbour moves away by
 * `GROUP_GAP`. The hit test keeps `IslandGeometry.tiles`; the painted shape differs from it by under a world unit.
 */
export function tileShapes(geo: IslandGeometry, config: Config): TileShape[] {
  const n = geo.tiles.length;
  const shape = (quads: readonly Quad[], i: number): Quad => {
    const q = quads[i] as Quad;
    const prev = quads[(i + n - 1) % n] as Quad;
    const next = quads[(i + 1) % n] as Quad;
    const def = config.board[i];
    const toPrev = joined(def, config.board[(i + n - 1) % n]);
    const toNext = joined(def, config.board[(i + 1) % n]);
    // Start edge (0 outer, 3 inner) meets the previous tile's end edge (1 outer, 2 inner), and so on.
    const start = (k: 0 | 3, other: 1 | 2, end: 1 | 2): Point =>
      toPrev ? mid(q[k], prev[other]) : lerp(q[k], q[end], GROUP_GAP);
    const end = (k: 1 | 2, other: 0 | 3, start: 0 | 3): Point =>
      toNext ? mid(q[k], next[other]) : lerp(q[k], q[start], GROUP_GAP);
    return [start(0, 1, 1), end(1, 0, 0), end(2, 3, 3), start(3, 2, 2)];
  };
  return geo.tiles.map((_, i) => {
    const top = shape(geo.tiles, i);
    const kind = tileKind(config.board[i] as CellDef);
    const band: Quad | null =
      kind === 'group' || kind === 'infra'
        ? [top[0], top[1], lerp(top[1], top[2], BAND_DEPTH), lerp(top[0], top[3], BAND_DEPTH)]
        : null;
    return { top, feet: shape(geo.tileFeet, i), band };
  });
}

/**
 * Band colour of each cell: the group's (the pack's when it draws its own board, else the design token), with the
 * groups' lightness spread for colour-blind players (`separated`); infrastructure graphite; null for the rest.
 */
export function bandColors(config: Config, groups?: SkinManifest['groups']): (number | null)[] {
  const base = GROUP_IDS.map((g) =>
    groups !== undefined ? hexNumber(groups[g].color) : colorNumber(`group-${g.toLowerCase()}`),
  );
  const apart = separated(base);
  const byGroup = new Map(GROUP_IDS.map((g, k) => [g as string, apart[k] as number]));
  return config.board.map((def) => {
    if (def.kind === 'property') return byGroup.get(def.group) ?? null;
    return def.kind === 'infra' ? colorNumber('infra') : null;
  });
}

/** Top colour of a tile without a band: corners honey, events teal, taxes clay, all light over the road's cream. */
function toneOf(kind: TileKind, road: number): number {
  if (kind === 'corner') return mix(colorNumber('honey'), road, 0.42);
  if (kind === 'event') return mix(colorNumber('teal'), road, 0.22);
  if (kind === 'tax') return mix(colorNumber('clay'), road, 0.26);
  return road;
}

function flat(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y]);
}

/** Every tile, far ones first: side faces, the tinted top, the band and an outline in the tile's own colour. */
export function drawTiles(
  g: Graphics,
  geo: IslandGeometry,
  config: Config,
  groups?: SkinManifest['groups'],
): void {
  const u = geo.unit;
  const shapes = tileShapes(geo, config);
  const colors = bandColors(config, groups);
  const road = colorNumber('road');
  const side = colorNumber('road-edge');
  const ink = colorNumber('ink');
  for (const i of geo.order) {
    const { top, feet, band } = shapes[i] as TileShape;
    const color = colors[i] ?? null;
    const kind = tileKind(config.board[i] as CellDef);
    const face = color === null ? toneOf(kind, road) : mix(color, road, TINT);
    // Island plan I-V1: side faces lit from the left, like the cliff (atmosphere.ts).
    const sideBase = color === null ? side : mix(color, side, 0.35);
    const lit = shade(sideBase, 1.1);
    const dark = mix(sideBase, ink, 0.72);
    const c = mid(mid(top[0], top[1]), mid(top[2], top[3]));
    for (let a = 0; a < 4; a++) {
      const b = (a + 1) % 4;
      const pa = top[a] as Point;
      const pb = top[b] as Point;
      let normal = { x: pb.y - pa.y, y: -(pb.x - pa.x) };
      const m = mid(pa, pb);
      if (normal.x * (m.x - c.x) + normal.y * (m.y - c.y) < 0)
        normal = { x: -normal.x, y: -normal.y };
      g.poly(flat([pa, pb, feet[b] as Point, feet[a] as Point]), true).fill({
        color: mix(lit, dark, faceLight(normal)),
      });
    }
    g.poly(flat(top), true).fill({ color: face });
    if (band !== null && color !== null) {
      g.poly(flat(band), true).fill({ color });
      // The group's colour on the inner edge too (round-2 audit, island-1 H3): a building stands over the outer band
      // on the far side of the island, and the owner's cant (ownership.ts) is narrow, so the group still reads.
      g.poly(flat(ownerStrip(top)), true).fill({ color });
    }
    g.poly(flat(top), true).stroke({
      width: Math.max(1, 0.5 * u),
      color: color === null ? mix(face, ink, 0.6) : mix(color, ink, 0.75),
      join: 'round',
    });
  }
}

/** Where the sign of a band goes and its size (the icon's 24-unit box, its glyph about 20 of them) in canvas px. */
export function bandSign(
  band: Quad,
  unit: number,
): { readonly centre: Point; readonly size: number } {
  const outer = mid(band[0], band[1]);
  const inner = mid(band[2], band[3]);
  const depth = Math.hypot(outer.x - inner.x, outer.y - inner.y);
  const length = Math.hypot(band[1].x - band[0].x, band[1].y - band[0].y);
  return {
    centre: mid(lerp(band[0], band[1], SIGN_AT), lerp(band[3], band[2], SIGN_AT)),
    size: Math.max(SIGN_MIN, Math.min(depth * SIGN, length * 0.4, 7 * unit)),
  };
}

/**
 * The group's (or infrastructure's) sign in each band, in the card's cream: the group reads without colour too. Goes
 * into the cached island next to the cell icons.
 */
export function drawBandSigns(
  into: Container,
  geo: IslandGeometry,
  config: Config,
  skinId?: string,
): void {
  const shapes = tileShapes(geo, config);
  const cream = colorNumber('card');
  let infra = 0;
  config.board.forEach((def, i) => {
    const band = shapes[i]?.band;
    const nth = def.kind === 'infra' ? infra++ : 0;
    if (band === null || band === undefined) return;
    const name = cellIcon(def.kind, def.kind === 'property' ? def.group : null, nth, skinId);
    const { centre, size } = bandSign(band, geo.unit);
    const icon = new Graphics().svg(iconSvg(name, cream));
    icon.label = `band-sign-${i}`;
    icon.scale.set(size / 24);
    icon.position.set(centre.x - size / 2, centre.y - size / 2);
    into.addChild(icon);
  });
}
