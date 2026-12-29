/**
 * Island plan I-V1 and I-V2 (island audit 1-art H5, H6, «Інформація + вода і світло»): the island's atmosphere in code only, packs
 * and buildings untouched. Water deepens away from the island with a light shoal along the shore, the cliff takes
 * light from the left, the land is 12 % more saturated. Colours come from the base palette or the pack's own
 * `environment`, so every skin gets the same treatment.
 */
import { Graphics } from 'pixi.js';
import type { IslandGeometry } from './island.ts';
import type { Point } from './path.ts';

/** Land (sand, shore, plaza, meadow) is this much more saturated than its token or pack colour (Pasha: +10–15 %). */
export const LAND_SATURATION = 1.12;

type Rgb = readonly [number, number, number];

function channels(c: number): Rgb {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

function pack([r, g, b]: Rgb): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return (ch(r) << 16) | (ch(g) << 8) | ch(b);
}

/** `t` of `a` over `b`, per channel. */
export function mix(a: number, b: number, t: number): number {
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  return pack([ar * t + br * (1 - t), ag * t + bg * (1 - t), ab * t + bb * (1 - t)]);
}

/** Hue in turns, saturation and lightness in 0..1. */
function toHsl(c: number): Rgb {
  const [r, g, b] = channels(c).map((v) => v / 255) as unknown as Rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl([h, s, l]: Rgb): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const k = (n: number): number => (n + h * 12) % 12;
  const f = (n: number): number => l - (c / 2) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return pack([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/** `color` with its HSL saturation times `k` (capped at 1). */
export function saturate(color: number, k: number): number {
  const [h, s, l] = toHsl(color);
  return fromHsl([h, Math.min(1, s * k), l]);
}

/** `color` with its HSL lightness times `l` and saturation times `s` (both capped at 1). */
export function shade(color: number, l: number, s = 1): number {
  const [h, s0, l0] = toHsl(color);
  return fromHsl([h, Math.min(1, s0 * s), Math.min(1, l0 * l)]);
}

/** WCAG relative luminance, 0..1. */
export function luminance(color: number): number {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(color);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Island plan I-V1: the outline of a clay figure, a dark tone of its own colour instead of black ink. */
export function clayEdge(color: number): number {
  return shade(color, 0.42, 1.1);
}

/** `#rrggbb` of a colour number, for CSS. */
export function cssHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** The water from the canvas edge in to the shore. */
export interface WaterTones {
  /** Open water at the canvas edge; the page around the canvas takes it too (`BoardView.onWater`). */
  readonly deep: number;
  /** The steps from open water to the shoal, outermost first, one per `IslandGeometry.shoal` ring. */
  readonly steps: readonly number[];
  /** Ripples on open water. */
  readonly ripple: number;
}

/** Tones of `water` (the token or the pack's), with the shoal lightened towards `sand`. */
export function waterTones(water: number, sand: number, foam: number, ink: number): WaterTones {
  // Darker and a touch towards the ink, not a brighter cyan: pastel water keeps its hue at depth.
  const deep = mix(shade(water, 0.7), ink, 0.88);
  const shoal = mix(shade(water, 1.12), sand, 0.6);
  return {
    deep,
    steps: [mix(water, deep, 0.45), water, mix(shoal, water, 0.5), shoal],
    ripple: mix(foam, deep, 0.35),
  };
}

/** Light comes from the left (and a little from the front): the cliff faces turned that way are lit. */
const LIGHT: Point = { x: -0.8, y: 0.6 };

/**
 * How lit a face with the outward screen normal `n` is: 1 facing the light, 0 facing away from it. Faces turned
 * towards the viewer stay between the two.
 */
export function faceLight(n: Point): number {
  const l = Math.hypot(n.x, n.y) || 1;
  return Math.max(0, Math.min(1, ((n.x * LIGHT.x + n.y * LIGHT.y) / l + 1) / 2));
}

/** `points` held inside the canvas: the cached island texture never grows past the canvas (island audit 4-perf). */
function inside(points: readonly Point[], width: number, height: number): number[] {
  return points.flatMap((p) => [
    Math.max(0, Math.min(width, p.x)),
    Math.max(0, Math.min(height, p.y)),
  ]);
}

/** Share of the room between the cliff's foot and the canvas edge the shoal may take (re-audit r6 i1 M1). */
const SHOAL_ROOM = 0.6;

/**
 * Re-audit r6 i1 M1: the shoal's rings (outermost first, point k of each off `foot[k]`, the cliff's foot) eased into
 * the canvas instead of cut by its edge, which drew a straight line beside the island. Along each axis, where the
 * outermost ring would pass `SHOAL_ROOM` of the room to the edge, every ring at that point narrows by the same factor:
 * near a side the rings follow the shore, closer together and in their order, and stop short of the edge. Where there
 * is room nothing moves. The cached island texture still never grows past the canvas (island audit 4-perf).
 */
export function easedRings(
  rings: readonly (readonly Point[])[],
  foot: readonly Point[],
  width: number,
  height: number,
): number[][] {
  const outer = rings[0] ?? [];
  /** Factor for the ring offsets at a point along one axis: 1 with room, below it as the outer ring nears the edge. */
  const factor = (v: number, from: number, max: number): number => {
    const d = Math.abs(v - from);
    if (d === 0) return 1;
    const cap = SHOAL_ROOM * Math.max(0, v > from ? max - from : from);
    // As it is up to half the cap, then bent (same slope) so that it only nears the cap.
    const knee = cap / 2;
    if (d <= knee) return 1;
    if (knee === 0) return 0;
    return (knee + knee * Math.tanh((d - knee) / knee)) / d;
  };
  const scale = outer.map((p, k) => {
    const f = foot[k] ?? p;
    return { x: factor(p.x, f.x, width), y: factor(p.y, f.y, height) };
  });
  return rings.map((ring) =>
    ring.flatMap((p, k) => {
      const f = foot[k] ?? p;
      const s = scale[k] ?? { x: 1, y: 1 };
      return [
        Math.max(0, Math.min(width, f.x + (p.x - f.x) * s.x)),
        Math.max(0, Math.min(height, f.y + (p.y - f.y) * s.y)),
      ];
    }),
  );
}

/** Open water over the whole canvas, its ripples, the steps of the shoal and the island's shadow on the water. */
export function drawWater(
  g: Graphics,
  geo: IslandGeometry,
  width: number,
  height: number,
  tones: WaterTones,
): void {
  const u = geo.unit;
  g.rect(0, 0, width, height).fill({ color: tones.deep });
  for (let k = 0; k < 9; k++) {
    const x = (k * 137) % width;
    const y = (k * 89 + 40) % height;
    g.moveTo(x, y)
      .quadraticCurveTo(x + 4 * u, y - 3 * u, x + 8 * u, y)
      .quadraticCurveTo(x + 12 * u, y + 3 * u, x + 16 * u, y)
      .stroke({ width: Math.max(1, 0.8 * u), color: tones.ripple, cap: 'round' });
  }
  // The island's shadow on open water, under the shoal so the shoal stays light.
  const [shadow = []] = easedRings([geo.shadow], geo.cliff, width, height);
  g.poly(shadow, true).fill({ color: tones.deep, alpha: 0.28 });
  easedRings(geo.shoal, geo.cliff, width, height).forEach((ring, k) => {
    const color = tones.steps[k];
    if (color !== undefined) g.poly(ring, true).fill({ color });
  });
  // A short contact shadow at the cliff's foot, cast to the right: the light comes from the left.
  g.poly(
    inside(
      geo.cliff.map((p) => ({ x: p.x + 5 * u, y: p.y + u })),
      width,
      height,
    ),
    true,
  ).fill({ color: tones.deep, alpha: 0.3 });
}

/** Fixed spots for `n` stars over the whole canvas (an R2 sequence: even and without rows), `size` 0, 1 or 2. */
export function starSpots(
  n: number,
  width: number,
  height: number,
): (Point & { readonly size: number })[] {
  return Array.from({ length: n }, (_, k) => ({
    x: width * ((0.5 + k * 0.7548777) % 1),
    y: height * ((0.5 + k * 0.5698403) % 1),
    size: k % 7 === 0 ? 2 : k % 3 === 0 ? 1 : 0,
  }));
}

/** Stars on the still sky; the life layer adds the ones that twinkle. */
const STARS = 110;

/** The surround of a skin whose island floats in a starry sky (`environment.surround`): no ripples, shoal or shadow. */
export function drawSky(
  g: Graphics,
  geo: IslandGeometry,
  width: number,
  height: number,
  tones: WaterTones,
  star: number,
): void {
  const u = geo.unit;
  g.rect(0, 0, width, height).fill({ color: tones.deep });
  // A soft glow around the plateau in the place of the shoal, then the stars over it.
  for (const ring of easedRings(geo.shoal, geo.cliff, width, height))
    g.poly(ring, true).fill({ color: tones.steps[1] ?? tones.deep, alpha: 0.12 });
  for (const s of starSpots(STARS, width, height)) {
    g.circle(s.x, s.y, Math.max(0.8, (0.6 + 0.5 * s.size) * u)).fill({
      color: star,
      alpha: 0.5 + 0.22 * s.size,
    });
  }
}

/** Shafts of light in the deep, as shares of the width: where one enters at the top and how wide it is. */
const RAYS: readonly (readonly [number, number])[] = [
  [-0.12, 0.1],
  [0.1, 0.05],
  [0.3, 0.14],
  [0.58, 0.07],
  [0.78, 0.12],
];
/**
 * A shaft is this many faint layers, each narrower and further from the canvas's edges, so it fades out before them:
 * the page around the canvas is plain open water.
 */
const RAY_LAYERS = 6;
const RAY_ALPHA = 0.016;
const RAY_INSET = 0.035;
/** Bubbles that hang in the still water; the life layer adds the ones that rise. */
const STILL_BUBBLES = 26;

/**
 * The surround of a skin whose island is a sea bed (`environment.surround`): light falls through the water from the
 * upper left, as on everything that stands on the island, and bubbles hang in it. No ripples: the surface is far up.
 */
export function drawDeep(
  g: Graphics,
  geo: IslandGeometry,
  width: number,
  height: number,
  tones: WaterTones,
  light: number,
): void {
  const u = geo.unit;
  g.rect(0, 0, width, height).fill({ color: tones.deep });
  const lean = 0.45 * height;
  for (const [at, wide] of RAYS) {
    for (let k = 0; k < RAY_LAYERS; k++) {
      const thin = (0.1 * k * wide * width) / 2;
      const x = at * width + thin;
      const w = wide * width - 2 * thin;
      const shaft = [
        { x, y: 0 },
        { x: x + w, y: 0 },
        { x: x + 1.7 * w + lean, y: height },
        { x: x + lean, y: height },
      ];
      const edge = RAY_INSET * (k + 0.5) * Math.min(width, height);
      const lit = clipped(shaft, edge, width, height);
      if (lit.length > 2)
        g.poly(
          lit.flatMap((p) => [p.x, p.y]),
          true,
        ).fill({ color: light, alpha: RAY_ALPHA });
    }
  }
  // The sand of the bed shows through around the island, in the place of the shoal.
  easedRings(geo.shoal, geo.cliff, width, height).forEach((ring, k) => {
    const color = tones.steps[k];
    if (color !== undefined) g.poly(ring, true).fill({ color, alpha: 0.4 });
  });
  for (const s of starSpots(STILL_BUBBLES, width, height)) {
    g.circle(s.x, s.y, (1.3 + 0.9 * s.size) * u).stroke({
      width: Math.max(0.8, 0.5 * u),
      color: light,
      alpha: 0.3,
    });
  }
}

/** The part of a convex outline at least `edge` px inside the canvas. */
function clipped(points: readonly Point[], edge: number, width: number, height: number): Point[] {
  // `room` = how far inside one side of the canvas a point lies; the outline is cut where it is 0.
  const cut = (from: readonly Point[], room: (p: Point) => number): Point[] =>
    from.flatMap((p, k) => {
      const q = from[(k + 1) % from.length] as Point;
      const [a, b] = [room(p), room(q)];
      const kept = a >= 0 ? [p] : [];
      if (a >= 0 === b >= 0) return kept;
      const t = a / (a - b);
      return [...kept, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }];
    });
  const sides = [
    (p: Point) => p.x - edge,
    (p: Point) => width - edge - p.x,
    (p: Point) => p.y - edge,
    (p: Point) => height - edge - p.y,
  ];
  return sides.reduce(cut, [...points]);
}

/** The cliff under the shore, a face per shore segment, lit from the left and dark on the right. */
export function drawCliff(g: Graphics, geo: IslandGeometry, lit: number, dark: number): void {
  const { shore, cliff, centre } = geo;
  const n = shore.length;
  for (let k = 0; k < n; k++) {
    const a = shore[k] as Point;
    const b = shore[(k + 1) % n] as Point;
    const c = cliff[(k + 1) % n] as Point;
    const d = cliff[k] as Point;
    let normal = { x: b.y - a.y, y: -(b.x - a.x) };
    const mid = { x: (a.x + b.x) / 2 - centre.x, y: (a.y + b.y) / 2 - centre.y };
    if (normal.x * mid.x + normal.y * mid.y < 0) normal = { x: -normal.x, y: -normal.y };
    // Faces turned away from the viewer are hidden under the shore's top.
    if (normal.y <= 0) continue;
    g.poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y], true).fill({
      color: mix(lit, dark, faceLight(normal)),
    });
  }
}

/** The shade under a decision card reaches this many board px above the card's top. */
export const VIGNETTE_FADE = 48;
/** Darkest shade, at the board's bottom edge. */
export const VIGNETTE_ALPHA = 0.38;
/** Bands per edge: enough that the steps of the fade do not read as stripes (round-2 audit, island-1 H5). */
const VIGNETTE_STEPS = 40;

/** Board px the page covers along each edge of the canvas. */
export interface CoveredEdges {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * Island plan I-V2: a vignette under the chrome that covers the canvas's edges (I-R3 safe area: HUD on top, dock or a
 * decision card below, side panels), so its edge reads against the island. Each covered edge fades in from
 * `VIGNETTE_FADE` px past the chrome. In screen space (never zoomed); nothing on an edge nothing covers.
 */
export function drawEdgeVignette(
  g: Graphics,
  width: number,
  height: number,
  covered: CoveredEdges,
  color: number,
): void {
  g.clear();
  const edge = (px: number, size: number, rect: (from: number, depth: number) => void): void => {
    if (px <= 0) return;
    const reach = Math.min(size, px + VIGNETTE_FADE);
    const band = reach / VIGNETTE_STEPS;
    for (let k = 0; k < VIGNETTE_STEPS; k++) {
      const t = (k + 1) / VIGNETTE_STEPS;
      // Bands meet edge to edge: an overlap doubles the shade along a seam, and where a side meets the bottom the
      // seams cross into a grid of dark lines on the water (round-2 audit, island-1 H5 / island-4 M3).
      rect(k * band, band);
      g.fill({ color, alpha: VIGNETTE_ALPHA * t * t });
    }
  };
  // `from` counts from the inner end of the fade towards the edge; every band is held inside the canvas.
  const reachOf = (px: number, size: number): number => Math.min(size, px + VIGNETTE_FADE);
  const span = (a: number, b: number, size: number): [number, number] => {
    const lo = Math.max(0, Math.min(a, b));
    return [lo, Math.min(size, Math.max(a, b)) - lo];
  };
  edge(covered.bottom, height, (from, d) => {
    const [y, h] = span(
      height - reachOf(covered.bottom, height) + from,
      height - reachOf(covered.bottom, height) + from + d,
      height,
    );
    g.rect(0, y, width, h);
  });
  edge(covered.top, height, (from, d) => {
    const [y, h] = span(
      reachOf(covered.top, height) - from - d,
      reachOf(covered.top, height) - from,
      height,
    );
    g.rect(0, y, width, h);
  });
  edge(covered.left, width, (from, d) => {
    const [x, w] = span(
      reachOf(covered.left, width) - from - d,
      reachOf(covered.left, width) - from,
      width,
    );
    g.rect(x, 0, w, height);
  });
  edge(covered.right, width, (from, d) => {
    const [x, w] = span(
      width - reachOf(covered.right, width) + from,
      width - reachOf(covered.right, width) + from + d,
      width,
    );
    g.rect(x, 0, w, height);
  });
}

/** The vignette under a decision card that covers the bottom `covered` board px (Z1) alone. */
export function drawVignette(
  g: Graphics,
  width: number,
  height: number,
  covered: number,
  color: number,
): void {
  drawEdgeVignette(g, width, height, { top: 0, right: 0, bottom: covered, left: 0 }, color);
}

/** Island plan I-V3: a corner's sign is this much bigger than a cell icon. */
export const CORNER_SIGN = 1.45;

/** Colour token of each corner's plaque (they differ, audit 1-art M1); null for every other cell. */
export function cornerPlaque(kind: string): string | null {
  switch (kind) {
    case 'start':
      return 'primary';
    case 'jail':
      return 'infra';
    case 'fair':
      return 'honey-lip';
    case 'goToJail':
      return 'teal';
    default:
      return null;
  }
}

/** A raised round plaque (2:1 iso) `size` across at `p`: its edge in a dark tone, its top lit from the left. */
export function drawPlaque(p: Point, size: number, unit: number, color: number): Graphics {
  const rx = size / 2;
  const ry = size / 4;
  const lift = 1.6 * unit;
  return new Graphics()
    .ellipse(p.x + unit, p.y + lift * 0.7, rx * 1.04, ry * 1.04)
    .fill({ color: clayEdge(color), alpha: 0.35 })
    .ellipse(p.x, p.y, rx, ry)
    .fill({ color: clayEdge(color) })
    .ellipse(p.x, p.y - lift, rx, ry)
    .fill({ color })
    .stroke({ width: Math.max(1, 0.4 * unit), color: clayEdge(color) })
    .ellipse(p.x - rx * 0.3, p.y - lift - ry * 0.3, rx * 0.45, ry * 0.4)
    .fill({ color: shade(color, 1.25), alpha: 0.35 });
}
