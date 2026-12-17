import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PLAYER_COUNT, color, colorNumber, colors, playerColor, tokensCss } from './tokens.ts';

const CSS_PATH = fileURLToPath(new URL('./tokens.css', import.meta.url));

/** WCAG 2.1 relative luminance contrast of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens (design system v1.1)', () => {
  it('tokens.css is generated from tokens.json', () => {
    // `pnpm --filter @rollisle/client tokens` rewrites the file.
    if (process.env['UPDATE_TOKENS'] === '1') writeFileSync(CSS_PATH, tokensCss());
    expect(readFileSync(CSS_PATH, 'utf8')).toBe(tokensCss());
  });

  it('has 5 player colors, each with its own text color at ≥4.5:1 (Z11)', () => {
    for (let n = 1; n <= PLAYER_COUNT; n++) {
      const { fill, on } = playerColor(n);
      expect(contrast(fill, on)).toBeGreaterThanOrEqual(4.5);
    }
    expect(() => playerColor(6)).toThrow();
  });

  it('focus is a double ring: graphite outer, white inner', () => {
    expect(color('focus')).toBe(color('ink'));
    expect(color('focus-inner')).toBe('#ffffff');
    expect(contrast(color('focus'), color('surface-0'))).toBeGreaterThanOrEqual(3);
  });

  it('groups A–F and infrastructure carry white text at ≥4.5:1', () => {
    for (const g of ['a', 'b', 'c', 'd', 'e', 'f']) {
      expect(contrast(color(`group-${g}`), color('ink-inverse'))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(color('infra'), color('ink-inverse'))).toBeGreaterThanOrEqual(4.5);
  });

  it('gives PixiJS numbers and refuses unknown or non-hex tokens', () => {
    expect(colorNumber('ink')).toBe(0x2a2420);
    expect(() => color('nope')).toThrow();
    expect(() => colorNumber('scrim')).toThrow();
    expect(Object.keys(colors).length).toBeGreaterThan(40);
  });
});
