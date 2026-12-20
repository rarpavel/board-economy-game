/**
 * Group colours of the board tiles, told apart also without full colour vision (island audit C2, plan I-T1). The
 * packs' colours (and the design tokens of the base board) sit in a narrow lightness band (L* 32–46), so under
 * deuteranopia two groups of a pack fall within ΔE 5–9 of each other. `separated()` keeps each colour's hue and
 * chroma and moves only the lightness of the closest pairs apart. Pure numbers, so it is unit-tested without WebGL.
 */

type Lab = readonly [number, number, number];

const toLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const fromLinear = (c: number): number => {
  const v = Math.min(1, Math.max(0, c));
  return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
};

const channels = (rgb: number): [number, number, number] => [
  toLinear((rgb >> 16) & 255),
  toLinear((rgb >> 8) & 255),
  toLinear(rgb & 255),
];

const pack = (r: number, g: number, b: number): number =>
  (fromLinear(r) << 16) | (fromLinear(g) << 8) | fromLinear(b);

/** CIE L*a*b* (D65) of a 0xrrggbb colour. */
export function toLab(rgb: number): Lab {
  const [r, g, b] = channels(rgb);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** 0xrrggbb of a L*a*b* colour, clipped to sRGB. */
export function fromLab([l, a, bb]: Lab): number {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - bb / 200;
  const inv = (t: number): number => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const x = inv(fx) * 0.95047;
  const y = inv(fy);
  const z = inv(fz) * 1.08883;
  return pack(
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  );
}

/** How a colour looks with deuteranopia (Machado, Oliveira and Fernandes 2009, severity 1). */
export function deuteranope(rgb: number): number {
  const [r, g, b] = channels(rgb);
  return pack(
    0.367322 * r + 0.860646 * g - 0.227968 * b,
    0.280085 * r + 0.672501 * g + 0.047413 * b,
    -0.01182 * r + 0.04294 * g + 0.968881 * b,
  );
}

/** CIE76 colour difference. */
export function deltaE(p: number, q: number): number {
  const a = toLab(p);
  const b = toLab(q);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Smallest difference, with deuteranopia, between two of `colors`; with the pair's indices. */
export function closestPair(colors: readonly number[]): {
  readonly de: number;
  readonly i: number;
  readonly j: number;
} {
  let best = { de: Number.POSITIVE_INFINITY, i: 0, j: 0 };
  const seen = colors.map(deuteranope);
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length; j++) {
      const de = deltaE(seen[i] as number, seen[j] as number);
      if (de < best.de) best = { de, i, j };
    }
  }
  return best;
}

/** Wanted ΔE between any two group colours as a deuteranope sees them. */
export const SEPARATION = 18;
/** Lightness stays in this range: dark enough for a light sign on the band, light enough to stay a colour. */
const L_MIN = 28;
const L_MAX = 58;
const STEP = 1.5;
const ROUNDS = 60;

/**
 * `colors` with the closest pair (as a deuteranope sees them) pushed apart in lightness, one step at a time, the
 * lighter one up and the darker one down, until every pair is `SEPARATION` apart or no step is left. Hue and chroma
 * stay. Deterministic; colours that are already apart come back unchanged.
 */
export function separated(colors: readonly number[]): number[] {
  const labs = colors.map((c) => [...toLab(c)] as [number, number, number]);
  const out = [...colors];
  for (let k = 0; k < ROUNDS; k++) {
    const { de, i, j } = closestPair(out);
    if (de >= SEPARATION) break;
    const [up, down] = (labs[i] as Lab)[0] >= (labs[j] as Lab)[0] ? [i, j] : [j, i];
    const lighter = labs[up] as [number, number, number];
    const darker = labs[down] as [number, number, number];
    const canUp = lighter[0] + STEP <= L_MAX;
    const canDown = darker[0] - STEP >= L_MIN;
    if (!canUp && !canDown) break;
    if (canUp) {
      lighter[0] += STEP;
      out[up] = fromLab(lighter);
    }
    if (canDown) {
      darker[0] -= STEP;
      out[down] = fromLab(darker);
    }
  }
  return out;
}
