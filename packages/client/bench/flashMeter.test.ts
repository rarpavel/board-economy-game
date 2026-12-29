/** Issue 108 (spec §25 З770): the flash meter against pictures whose flashes are known. */
import { describe, expect, test } from 'vitest';
import { CHANGES_LIMIT, FlashMeter, type FlashReport } from './flashMeter.ts';

const COLUMNS = 120;
const ROWS = 100;
type Rgb = readonly [number, number, number];
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/** Two seconds at 60 frames of what `colour` says of spot (x, y) at `s` seconds. */
function film(colour: (x: number, y: number, s: number) => Rgb): FlashReport {
  const meter = new FlashMeter(COLUMNS, ROWS);
  for (let f = 0; f < 120; f++) {
    const rgba = new Uint8ClampedArray(COLUMNS * ROWS * 4);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLUMNS; x++)
        rgba.set([...colour(x, y, f / 60), 255], (y * COLUMNS + x) * 4);
    meter.frame(rgba, (f * 1000) / 60);
  }
  return meter.report;
}

/** A `size` × `size` square of spots going between `a` and `b`, `hz` flashes a second. */
const flashing = (a: Rgb, b: Rgb, hz: number, size: number): FlashReport =>
  film((x, y, s) => (x < size && y < size && Math.floor(s * hz * 2 + 1e-6) % 2 === 1 ? b : a));

describe('flash meter', () => {
  test('five flashes a second over a large square are over the limit', () => {
    expect(flashing(BLACK, WHITE, 5, 60).general).toBeGreaterThan(CHANGES_LIMIT);
  });

  test('four are over it too, and three are allowed at any size', () => {
    expect(flashing(BLACK, WHITE, 4, 100).general).toBeGreaterThan(CHANGES_LIMIT);
    expect(flashing(BLACK, WHITE, 3, 100).general).toBe(CHANGES_LIMIT);
  });

  test('a flash that fades in and out counts like a sudden one', () => {
    const grey = (s: number): number => 128 - 127 * Math.cos(2 * Math.PI * 5 * s);
    const r = film((_x, _y, s) => [grey(s), grey(s), grey(s)]);
    expect(r.general).toBeGreaterThan(CHANGES_LIMIT);
  });

  test('a small square may flash faster: it covers under a quarter of the window', () => {
    const r = flashing(BLACK, WHITE, 5, 30);
    expect(r.general).toBe(0);
    expect(r.generalArea).toBeGreaterThan(0.6);
  });

  test('a square just over a quarter of the window counts in the far corner too', () => {
    const r = film((x, y, s) =>
      x >= COLUMNS - 35 && y >= ROWS - 39 && Math.floor(s * 10 + 1e-6) % 2 === 1 ? WHITE : BLACK,
    );
    expect(r.general).toBeGreaterThan(CHANGES_LIMIT);
  });

  test('halves of the picture that flash in turn count as one flashing picture', () => {
    const r = film((x, _y, s) => {
      const half = Math.floor(s * 10 + 1e-6);
      return half % 2 === 1 && Math.floor(half / 2) % 2 === (x < COLUMNS / 2 ? 0 : 1)
        ? WHITE
        : BLACK;
    });
    expect(r.general).toBeGreaterThan(CHANGES_LIMIT);
  });

  test('a change of luminance under 0.1, or between two light colours, is no flash', () => {
    expect(flashing([120, 120, 120], [130, 130, 130], 5, 100).generalArea).toBe(0);
    expect(flashing([232, 232, 232], WHITE, 5, 100).generalArea).toBe(0);
  });

  test('a saturated red counts even where the luminance hardly changes', () => {
    const r = flashing([90, 90, 90], [200, 0, 0], 5, 60);
    expect(r.general).toBe(0);
    expect(r.red).toBeGreaterThan(CHANGES_LIMIT);
  });
});
