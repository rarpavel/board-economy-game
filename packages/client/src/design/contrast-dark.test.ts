/**
 * Spec §25 З920: the dark theme holds the contrast the light one does (text ≥ 4.5:1, control edges and graphics ≥ 3:1,
 * WCAG 1.4.3 and 1.4.11), and leaves the board, the players and the groups alone.
 */
import { describe, expect, it } from 'vitest';
import source from './tokens.json';
import { colors, darkColors, gradient, tokensCss } from './tokens.ts';

const dark = darkColors();

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** A token of the dark theme, or a hex as it is. */
const of = (name: string): string => (name.startsWith('#') ? name : (dark[name] ?? ''));

const SURFACES = ['surface-0', 'surface-1', 'surface-2', 'card'];
/** The dark ends of the regular button's fill; the light theme's are cream-hi and cream. */
const BUTTON = (
  source.gradient.tokens.find((t) => t.name === 'grad-cream')?.dark?.match(/#[0-9a-f]{6}/g) ?? []
).map(String);

const TEXT: [string, string[]][] = [
  ['ink', [...SURFACES, 'honey-soft', 'danger-soft', 'primary-soft', ...BUTTON]],
  ['ink-muted', [...SURFACES, ...BUTTON]],
  ['espresso-ink', BUTTON],
  ['icon-ink', ['card']],
  ['honey-ink', ['honey-soft', 'surface-0', 'card']],
  ['teal-ink', ['surface-0', 'card']],
  ['link', ['surface-0', 'card']],
  ['clay-ink', ['surface-0', 'card']],
  ['success', ['surface-0', 'surface-1', 'card']],
  ['danger', ['surface-0', 'card', 'danger-soft', ...BUTTON]],
  ['graphite', ['honey-hi', 'honey']],
  ['ink-inverse', ['clay-hi', 'clay', 'teal-hi', 'teal', 'danger-fill']],
];
const GRAPHICS: [string, string[]][] = [
  ['line-strong', SURFACES],
  ['focus', SURFACES],
  ['primary', ['surface-0', 'card']],
  ['cream-hi', ['success-fill', 'line-strong']],
  ['success-fill', ['card']],
  ['clay-ink', ['card', 'surface-1']],
  ['teal-ink', ['card', 'surface-1']],
  ['infra-ink', ['card', 'surface-0']],
];

describe('dark theme', () => {
  it('knows the ends of the dark button', () => expect(BUTTON).toHaveLength(2));

  it.each(TEXT)('%s as text ≥ 4.5:1', (fg, bgs) => {
    for (const bg of bgs)
      expect(contrast(of(fg), of(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAPHICS)('%s as an edge or a mark ≥ 3:1', (fg, bgs) => {
    for (const bg of bgs)
      expect(contrast(of(fg), of(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it('keeps the colours of the board, the players, the groups and the cosmetics', () => {
    const fixed = Object.keys(colors).filter((n) =>
      /^(island|hub-water|life|road|group|infra$|player|cosmetic|coin|art)(-|$)/.test(n),
    );
    expect(fixed.length).toBeGreaterThan(40);
    for (const name of fixed) expect(dark[name], name).toBe(colors[name]);
  });

  it('is written after the light values, under data-theme only', () => {
    const [light = '', night = ''] = tokensCss().split(":root[data-theme='dark']");
    expect(light).toContain(`--grad-cream: ${gradient['grad-cream']};`);
    expect(light).not.toContain('color-scheme');
    expect(night).toContain('color-scheme: dark;');
    expect(night).toContain(`--surface-0: ${dark['surface-0']};`);
  });
});
