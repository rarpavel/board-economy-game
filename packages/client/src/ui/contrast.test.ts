/**
 * #92 part a: contrast of the component states the UI kit draws, from tokens (text ≥4.5:1, graphics and control borders
 * ≥3:1, UX v2 §2): default, pressed, disabled, critical, banners, badges, the timer ring.
 */
import { describe, expect, it } from 'vitest';
import { color } from '../design/tokens.ts';

function luminance(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = v.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(color(a)), luminance(color(b))].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

const TEXT: [string, string, string][] = [
  ['context button', 'ink-inverse', 'primary'],
  ['context button pressed', 'ink-inverse', 'primary-pressed'],
  ['disabled button', 'ink-muted', 'surface-2'],
  ['secondary button', 'ink', 'card'],
  ['text button', 'ink-muted', 'surface-0'],
  ['critical seconds', 'danger', 'surface-0'],
  ['system banner', 'ink-inverse', 'ink'],
  ['hint banner', 'ink', 'honey-soft'],
  ['warning banner', 'ink', 'danger-soft'],
  ['badge', 'ink', 'honey'],
  ['chip', 'ink', 'surface-2'],
  ['sheet tab', 'ink', 'surface-2'],
  ['card meta', 'ink-muted', 'card'],
  ['plus', 'success', 'card'],
  ['minus', 'danger', 'card'],
];

const GRAPHICS: [string, string, string][] = [
  ['control border', 'line-strong', 'card'],
  ['timer ring', 'honey-ink', 'surface-0'],
  ['critical ring', 'danger', 'surface-0'],
  ['focus ring', 'focus', 'surface-0'],
  ['sheet handle', 'line-strong', 'surface-1'],
];

describe('component state contrast (#92 part a)', () => {
  it.each(TEXT)('%s: text ≥ 4.5:1', (_, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(GRAPHICS)('%s: graphics ≥ 3:1', (_, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
