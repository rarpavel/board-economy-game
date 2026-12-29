/**
 * Flashes by WCAG 2.1 (2.3.1 Three Flashes or Below Threshold), counted on frames of what the player sees (issue 108,
 * spec §25 З771). A flash is a pair of opposing changes: of relative luminance by 0.1 or more with the darker side
 * under 0.8 (general), or into and out of a saturated red (red). It counts where
 * the spots that change the same way together cover more than a quarter of any 341 × 256 CSS px (10° of vision),
 * whichever spots they are each time; a second may hold three.
 */
/** A spot is this many CSS px wide and high: the meter reads the picture scaled down by it. */
export const SPOT = 4;
/** Three flashes are six changes. */
export const CHANGES_LIMIT = 6;
const WINDOW = { width: Math.round(341 / SPOT), height: 256 / SPOT };
/** A quarter of the window, in spots. */
const AREA_LIMIT = (WINDOW.width * WINDOW.height) / 4;
/** The window is tried at every fourth spot, and at the far edge. */
const STRIDE = 4;
const stops = (last: number): number[] => {
  const all: number[] = [];
  for (let at = 0; at < last; at += STRIDE) all.push(at);
  return [...all, last];
};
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
  /** The largest area that changed the same way together, as a share of the allowed one: under 1 nothing counts. */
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
  /** The way each spot changed last (1 up, -1 down), and when it last rose and fell. */
  private readonly way: Int8Array;
  private readonly rose: Float64Array;
  private readonly fell: Float64Array;
  private readonly sums: Uint32Array;
  /** Of each window: the way it changed last, and when it changed within the last second. */
  private readonly windows = new Map<number, { way: number; times: number[] }>();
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
    this.rose = new Float64Array(n).fill(-Infinity);
    this.fell = new Float64Array(n).fill(-Infinity);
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
    this.way[i] = way;
    (way === 1 ? this.rose : this.fell)[i] = now;
    this.lastChange = now;
  }

  /** After every spot of a frame: which windows changed over more than the allowed area. */
  measure(now: number): void {
    if (now !== this.lastChange) return;
    this.measureWay(this.rose, 1, now);
    this.measureWay(this.fell, -1, now);
  }

  private measureWay(when: Float64Array, way: number, now: number): void {
    const { columns, rows, sums } = this;
    const wide = columns + 1;
    for (let y = 0; y < rows; y++) {
      let line = 0;
      for (let x = 0; x < columns; x++) {
        if (now - (when[y * columns + x] as number) < TOGETHER) line += 1;
        sums[(y + 1) * wide + x + 1] = (sums[y * wide + x + 1] as number) + line;
      }
    }
    const w = Math.min(WINDOW.width, columns);
    const h = Math.min(WINDOW.height, rows);
    const sum = (x: number, y: number): number => sums[y * wide + x] as number;
    for (const y of stops(rows - h))
      for (const x of stops(columns - w)) {
        const spots = sum(x + w, y + h) - sum(x, y + h) - sum(x + w, y) + sum(x, y);
        this.area = Math.max(this.area, spots / AREA_LIMIT);
        if (spots <= AREA_LIMIT) continue;
        const id = y * columns + x;
        const seen = this.windows.get(id);
        if (seen?.way === way) continue;
        const last = seen?.times.at(-1) ?? -Infinity;
        // What changed before the window's last change belongs to that one, not to the way back.
        if (last > now - TOGETHER && this.since(when, last, x, y, w, h) <= AREA_LIMIT) continue;
        const times = [...(seen?.times ?? []).filter((t) => now - t < SECOND), now];
        this.windows.set(id, { way, times });
        if (times.length > this.most) {
          this.most = times.length;
          this.at = now;
        }
      }
  }

  /** Spots of one window that changed after `last`. */
  private since(
    when: Float64Array,
    last: number,
    x0: number,
    y0: number,
    w: number,
    h: number,
  ): number {
    let n = 0;
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) if ((when[y * this.columns + x] as number) > last) n += 1;
    return n;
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
