/**
 * Spec §25 З660: the QR encoder. The expected codes come from an independent encoder (python-qrcode 8, byte mode,
 * level M, its own choice of mask), so a slip in a table or in the layout shows here, not in a friend's camera.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { qrModules } from './qr.ts';

const LINK = 'https://play.rollisle.com/r/ABC234?i=k3Jd9Qm2Zx';
const LINK_CODE = [
  '#######.#.#.#..##.##.###..#######',
  '#.....#.###...#.##...#.#..#.....#',
  '#.###.#......##.#.###.###.#.###.#',
  '#.###.#.#.##...#..#..###..#.###.#',
  '#.###.#..##.#...#.#...#...#.###.#',
  '#.....#..##.#..####..##.#.#.....#',
  '#######.#.#.#.#.#.#.#.#.#.#######',
  '........##.#..####.#...##........',
  '#.##.###.##########..#.#..#..#.##',
  '.#####...##.##.######..##.##.####',
  '##...##..###.#..#.#.##.##.####..#',
  '#.......#..#...#.#.##.#...##.#..#',
  '#.##.###...##.#.#..##.####..##...',
  '##.#.#.#....###..#..###.#.#....#.',
  '.#.####...#.#....#.###..#.##.....',
  '###....###..#.##.....##.#####.#..',
  '#..#..#..#####....#.#######.#.#..',
  '.###...##..#..###...#####.#.##..#',
  '#######.#.###.##..#.##....###.#..',
  '#.##...#.##.##.#.####..#....#....',
  '..#####..#.#....#..#..#.#....###.',
  '##.#.#.###.....###..#.....#..#..#',
  '..##.###.##.#.##..###.###.##..###',
  '.####..#.#....##..#.#.#..#.#.#..#',
  '#.#.#.##.#.#.##.##.##.#######..##',
  '........####.#.##..#.#.##...##.#.',
  '#######.#.##.....#####.##.#.#..#.',
  '#.....#.#####...###....##...#####',
  '#.###.#..##.##.#####..#######.#.#',
  '#.###.#.#...#...##.#.##....#..###',
  '#.###.#.###.#.###...####..##.##..',
  '#.....#...###....##.#...######..#',
  '#######.#..#.##.##.#.#...#..###..',
];

const draw = (text: string): string[] =>
  (qrModules(text) ?? []).map((row) => row.map((dark) => (dark ? '#' : '.')).join(''));

describe('qrModules', () => {
  it('draws an invite link as the reference encoder does', () => {
    expect(draw(LINK)).toEqual(LINK_CODE);
  });

  // The longest text of every version: [bytes, side in modules, sha256 of the reference rows].
  it.each([
    [14, 21, '588d24648f29a1ec7bf8fbe522bcbdd4cb574edc08e2449d1848e43804fd8e7b'],
    [26, 25, 'b405f7ca23a7323e513022d3b46c3b7d9440e96940b264c46e8ae2179418904a'],
    [42, 29, 'fa6141eb8c8a19527a750f6ae654e1590f9ca57a6ad25bb9f3f70ea3d2254b09'],
    [62, 33, '76d7284478f981b9d5f5a7de18b8807480b47ae5fb41a794c65372396cb8f25d'],
    [84, 37, 'abae8b8206d0a74b3d0e55fc22077b7e122a8e06fdd90c47ec44dd1b230ee118'],
    [106, 41, '19ba4526399346b277f2a48f8cbcf88160d7dfcc058228e56f98f6944f1973f1'],
  ])('a text of %d bytes fills a code %d modules wide', (bytes, side, sha) => {
    const rows = draw(LINK.repeat(3).slice(0, bytes));
    expect(rows).toHaveLength(side);
    expect(createHash('sha256').update(rows.join('\n')).digest('hex')).toBe(sha);
  });

  it('refuses what does not fit, counting bytes and not letters', () => {
    expect(qrModules('x'.repeat(106))).not.toBeNull();
    expect(qrModules('x'.repeat(107))).toBeNull();
    expect(qrModules('ї'.repeat(54))).toBeNull();
  });
});
