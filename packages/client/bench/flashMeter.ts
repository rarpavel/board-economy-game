/**
 * Flashes by WCAG 2.1 (2.3.1 Three Flashes or Below Threshold), counted on frames of what the player sees (issue 108,
 * spec §25 З770). A flash is a pair of opposing changes: of relative luminance by 0.1 or more with the darker side
 * under 0.8 (general), or into and out of a saturated red (red). It counts where
 * the spots that flash and change the same way together cover more than a quarter of any 341 × 256 CSS px (10° of
 * vision); a second may hold three.
 *
 * The camera moving over the board also makes a spot lighter and darker, but its neighbours not at the same moment:
 * that is why the area is taken of one change at a time and not of every spot that changed within the second.
 */
/** A spot is this many CSS px wide and high: the meter reads the picture scaled down by it. */
export const SPOT = 4;
/** Three flashes are six changes. */
export const CHANGES_LIMIT = 6;
const WINDOW = { width: Math.round(341 / SPOT), height: 256 / SPOT };
/** A quarter of the window, in spots. */
const AREA_LIMIT = (WINDOW.width * WINDOW.height) / 4;
/** Changes kept of each spot: more than this many a second are not told apart. */
const KEPT = 16;
/** Just under a second, so three even flashes, whose seventh change starts the next second, stay three. */
const SECOND = 999;
/** Changes this close are one: half of a flash that comes more than three times a second is shorter. */
const TOGETHER = SECOND / 6;

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

export interface FlashReport {
  /** Most changes a second over more than the allowed area; two are one flash, CHANGES_LIMIT may pass. */
  readonly general: number;
  readonly red: number;
  /** The largest area that changed more often than CHANGES_LIMIT, as a share of the allowed one: over 1 fails. */
  readonly generalArea: number;
  readonly redArea: number;
  /** When the most changes were seen, in ms from the first frame. */
  readonly at: number;
}

/** The opposing changes of one value over a grid of spots. */
class Changes {
  private readonly columns: number;
  private readonly rows: number;
  private readonly step: number;
  /** The darker side of a change must be under this. */
  private readonly darkUnder: number;
  private readonly low: Float32Array;
  private readonly high: Float32Array;
  /** The way each spot changed last (1 up, -1 down), how often it changed, and when: the last KEPT times as a ring. */
  private readonly way: Int8Array;
  private readonly count: Uint32Array;
  private readonly times: Float64Array;
  /** Changes of each spot within the last second, for the spots that changed just now; 0 for the others. */
  private readonly recent: Uint8Array;
  private readonly sums: Uint32Array;
  private lastChange = -Infinity;
  most = 0;
  area = 0;
  at = 0;

  constructor(columns: number, rows: number, step: number, darkUnder: number) {
    const n = columns * rows;
    this.columns = columns;
    this.rows = rows;
    this.step = step;
    this.darkUnder = darkUnder;
    this.low = new Float32Array(n).fill(Infinity);
    this.high = new Float32Array(n).fill(-Infinity);
    this.way = new Int8Array(n);
    this.count = new Uint32Array(n);
    this.times = new Float64Array(n * KEPT).fill(-Infinity);
    this.recent = new Uint8Array(n);
    this.sums = new Uint32Array((columns + 1) * (rows + 1));
  }

  /** The value of spot `i` at `now`. */
  see(i: number, value: number, now: number): void {
    const low = Math.min(this.low[i] as number, value);
    const high = Math.max(this.high[i] as number, value);
    this.low[i] = low;
    this.high[i] = high;
    if (high - low < this.step || low >= this.darkUnder) return;
    // The value stands at one end of the span: that end says which way it went, and the next change starts here.
    const way = value === high ? 1 : -1;
    this.low[i] = value;
    this.high[i] = value;
    // Further the same way is the same change.
    if (way === this.way[i]) return;
    const k = this.count[i] as number;
    this.way[i] = way;
    this.count[i] = k + 1;
    this.times[i * KEPT + (k % KEPT)] = now;
    this.lastChange = now;
  }

  /** After every spot of a frame: the most changes that enough spots made together. */
  measure(now: number): void {
    if (now !== this.lastChange) return;
    const { recent, times, count } = this;
    for (let i = 0; i < recent.length; i++) {
      const last = times[i * KEPT + (((count[i] as number) + KEPT - 1) % KEPT)] as number;
      let n = 0;
      if (now - last < TOGETHER)
        for (let k = i * KEPT; k < (i + 1) * KEPT; k++)
          if (now - (times[k] as number) < SECOND) n += 1;
      recent[i] = n;
    }
    for (const way of [1, -1]) {
      this.area = Math.max(this.area, this.largest(way, CHANGES_LIMIT + 1));
      while (this.most < KEPT && this.largest(way, this.most + 1) > 1) {
        this.most += 1;
        this.at = now;
      }
    }
  }

  /** The largest area, as a share of the allowed one, whose spots just went `way` as their `changes`th change. */
  private largest(way: number, changes: number): number {
    const { columns, rows, sums } = this;
    const wide = columns + 1;
    let any = false;
    for (let y = 0; y < rows; y++) {
      let line = 0;
      for (let x = 0; x < columns; x++) {
        const i = y * columns + x;
        if ((this.recent[i] as number) >= changes && this.way[i] === way) {
          line += 1;
          any = true;
        }
        sums[(y + 1) * wide + x + 1] = (sums[y * wide + x + 1] as number) + line;
      }
    }
    if (!any) return 0;
    const w = Math.min(WINDOW.width, columns);
    const h = Math.min(WINDOW.height, rows);
    const sum = (x: number, y: number): number => sums[y * wide + x] as number;
    let spots = 0;
    for (let y = h; y <= rows; y++)
      for (let x = w; x <= columns; x++)
        spots = Math.max(spots, sum(x, y) - sum(x - w, y) - sum(x, y - h) + sum(x - w, y - h));
    return spots / AREA_LIMIT;
  }
}

export class FlashMeter {
  private readonly general: Changes;
  private readonly red: Changes;

  /** `columns` × `rows` spots: the picture's CSS size divided by SPOT. */
  constructor(columns: number, rows: number) {
    this.general = new Changes(columns, rows, 0.1, 0.8);
    this.red = new Changes(columns, rows, 20, Infinity);
  }

  /** One frame as RGBA bytes, one pixel a spot, at `now` ms. */
  frame(rgba: Uint8ClampedArray, now: number): void {
    for (let i = 0; i * 4 < rgba.length; i++) {
      const r = LINEAR[rgba[i * 4] as number] as number;
      const g = LINEAR[rgba[i * 4 + 1] as number] as number;
      const b = LINEAR[rgba[i * 4 + 2] as number] as number;
      this.general.see(i, 0.2126 * r + 0.7152 * g + 0.0722 * b, now);
      const saturated = r > 0 && r / (r + g + b) >= 0.8;
      this.red.see(i, saturated ? Math.max(0, (r - g - b) * 320) : 0, now);
    }
    this.general.measure(now);
    this.red.measure(now);
  }

  get report(): FlashReport {
    const { general, red } = this;
    const round = (v: number): number => Math.round(v * 100) / 100;
    return {
      general: general.most,
      red: red.most,
      generalArea: round(general.area),
      redArea: round(red.area),
      at: Math.round(red.most > general.most ? red.at : general.at),
    };
  }
}
