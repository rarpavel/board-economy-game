/**
 * QR code of a short link (spec §25 З660, D920), drawn on the device: the room's code never goes to a QR service.
 * ISO/IEC 18004, byte mode, error correction M, versions 1–6: up to 106 bytes, twice the length of an invite link.
 * Larger versions need more tables (version bits, uneven blocks) and draw modules too small to scan off a phone.
 */

interface Version {
  /** Data bytes of the whole symbol, error correction bytes of one block, equal blocks. */
  readonly data: number;
  readonly ec: number;
  readonly blocks: number;
}
const VERSIONS: readonly Version[] = [
  { data: 16, ec: 10, blocks: 1 },
  { data: 28, ec: 16, blocks: 1 },
  { data: 44, ec: 26, blocks: 1 },
  { data: 64, ec: 18, blocks: 2 },
  { data: 86, ec: 24, blocks: 2 },
  { data: 108, ec: 16, blocks: 4 },
];

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Product in GF(2^8) modulo x^8 + x^4 + x^3 + x^2 + 1. */
function gfMul(a: number, b: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((b >>> i) & 1) * a;
  }
  return z;
}

/** Reed–Solomon check bytes of one block. */
function checkBytes(block: readonly number[], count: number): number[] {
  // The generator polynomial (x - 2^0)…(x - 2^(count-1)), highest power first, its leading 1 left out.
  const gen: number[] = Array.from({ length: count }, (_, i) => (i === count - 1 ? 1 : 0));
  let root = 1;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) gen[j] = gfMul(gen[j] ?? 0, root) ^ (gen[j + 1] ?? 0);
    root = gfMul(root, 2);
  }
  const rest = gen.map(() => 0);
  for (const byte of block) {
    const factor = byte ^ (rest.shift() ?? 0);
    rest.push(0);
    gen.forEach((g, i) => (rest[i] = (rest[i] ?? 0) ^ gfMul(g, factor)));
  }
  return rest;
}

/** Header, text and padding, then the blocks interleaved with their check bytes. */
function codewords(bytes: Uint8Array, { data, ec, blocks }: Version): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number): void => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  // 4 + 8 bits of header leave exactly the 4-bit terminator to a whole byte.
  put(0, 4);
  const all = Array.from({ length: bits.length / 8 }, (_, i) =>
    bits.slice(i * 8, i * 8 + 8).reduce((n, bit) => (n << 1) | bit, 0),
  );
  for (let pad = 0xec; all.length < data; pad ^= 0xec ^ 0x11) all.push(pad);

  const size = data / blocks;
  const parts = Array.from({ length: blocks }, (_, i) => all.slice(i * size, (i + 1) * size));
  const checks = parts.map((p) => checkBytes(p, ec));
  const interleave = (rows: readonly number[][], length: number): number[] =>
    Array.from({ length }, (_, i) => rows.map((r) => r[i] ?? 0)).flat();
  return [...interleave(parts, size), ...interleave(checks, ec)];
}

type Grid = boolean[][];
const at = (grid: Grid, x: number, y: number): boolean => grid[y]?.[x] === true;

/** How hard a mask makes the symbol to read (the standard's four rules); the lowest wins. */
function penalty(grid: Grid): number {
  const n = grid.length;
  let score = 0;
  let dark = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const c = at(grid, x, y);
      if (c) dark++;
      if (
        x + 1 < n &&
        y + 1 < n &&
        c === at(grid, x + 1, y) &&
        c === at(grid, x, y + 1) &&
        c === at(grid, x + 1, y + 1)
      ) {
        score += 3;
      }
    }
    for (const get of [(i: number) => at(grid, i, y), (i: number) => at(grid, y, i)]) {
      const line = Array.from({ length: n }, (_, i) => (get(i) ? '1' : '0')).join('');
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
      // Lookaheads: a pattern may share its light side with the next one.
      score += 40 * (line.match(/(?=10111010000)|(?=00001011101)/g) ?? []).length;
    }
  }
  return score + 10 * Math.floor(Math.abs((dark * 20) / (n * n) - 10));
}

/** The modules of the code, row by row (true = dark), without the quiet zone; null for a text over 106 bytes. */
export function qrModules(text: string): readonly (readonly boolean[])[] | null {
  const bytes = new TextEncoder().encode(text);
  const index = VERSIONS.findIndex((v) => bytes.length + 2 <= v.data);
  const version = VERSIONS[index];
  if (version === undefined) return null;
  const n = 21 + index * 4;

  const grid: Grid = Array.from({ length: n }, () => Array.from({ length: n }, () => false));
  /** Finder, timing, alignment and format modules: no data and no mask there. */
  const fixed: Grid = grid.map((row) => [...row]);
  const set = (x: number, y: number, dark: boolean): void => {
    const row = grid[y];
    const mark = fixed[y];
    if (row === undefined || mark === undefined || x < 0 || x >= n) return;
    row[x] = dark;
    mark[x] = true;
  };

  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const square = (cx: number, cy: number, reach: number, light: readonly number[]): void => {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        set(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
      }
    }
  };
  square(3, 3, 4, [2, 4]);
  square(n - 4, 3, 4, [2, 4]);
  square(3, n - 4, 4, [2, 4]);
  if (index > 0) square(n - 7, n - 7, 2, [1]);

  const format = (mask: number): void => {
    // Level M is 00, so the five data bits are the mask itself; then the BCH remainder and the fixed XOR.
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      // Around the top left finder, stepping over the timing lines.
      if (i < 8) set(8, i < 6 ? i : i + 1, dark);
      else set(i === 8 ? 7 : 14 - i, 8, dark);
      // The copy beside the other two finders.
      if (i < 8) set(n - 1 - i, 8, dark);
      else set(8, n - 15 + i, dark);
    }
    set(8, n - 8, true);
  };
  format(0);

  const words = codewords(bytes, version);
  let bit = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let step = 0; step < n; step++) {
      const y = up ? n - 1 - step : step;
      for (const x of [right, right - 1]) {
        const row = grid[y];
        if (row === undefined || at(fixed, x, y)) continue;
        row[x] = (((words[bit >>> 3] ?? 0) >>> (7 - (bit & 7))) & 1) === 1;
        bit++;
      }
    }
  }

  const toggle = (mask: number): void => {
    const flips = MASKS[mask];
    grid.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!at(fixed, x, y) && flips?.(x, y) === true) row[x] = !dark;
      }),
    );
  };
  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < MASKS.length; mask++) {
    toggle(mask);
    format(mask);
    const score = penalty(grid);
    if (score < lowest) [best, lowest] = [mask, score];
    toggle(mask);
  }
  toggle(best);
  format(best);
  return grid;
}
