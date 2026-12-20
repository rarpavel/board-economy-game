/**
 * UI redesign stage 0: contrast of the new pairs of «Глина і мед 2.0» (text ≥4.5:1, large text and graphics ≥3:1,
 * UX v2 §2). Text on a gradient button is checked against both ends of the gradient; the HUD is checked as composited
 * over the lightest and the darkest part of the island it floats on.
 */
import { describe, expect, it } from 'vitest';
import { color } from './tokens.ts';

function rgb(value: string): [number, number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex !== undefined) {
    return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).concat(1) as [
      number,
      number,
      number,
      number,
    ];
  }
  const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
  if (m === null) throw new Error(`not a color: ${value}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}

/** A token as an opaque color: a translucent one is composited over `under`. */
function solid(name: string, under = '#ffffff'): [number, number, number] {
  const [r, g, b, a] = rgb(color(name));
  const [ur, ug, ub] = rgb(under.startsWith('#') ? under : color(under));
  return [r * a + ur * (1 - a), g * a + ug * (1 - a), b * a + ub * (1 - a)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(fg: [number, number, number], bg: [number, number, number]): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const pair = (fg: string, bg: string, under?: string): number =>
  contrast(solid(fg), solid(bg, under));

/** [what, text token, background tokens (every end of a gradient)] at 4.5:1. */
const TEXT: [string, string, string[]][] = [
  ['HUD text', 'on-espresso', ['espresso', 'espresso-2']],
  ['HUD secondary text', 'on-espresso-muted', ['espresso', 'espresso-2']],
  ['clay button', 'on-espresso', ['clay-hi', 'clay']],
  ['honey button and active player', 'ink', ['honey-hi', 'honey']],
  ['cream button', 'ink', ['cream-hi', 'cream']],
  ['cream button secondary text', 'ink-muted', ['cream-hi', 'cream']],
  ['teal (social) button', 'on-espresso', ['teal-hi', 'teal']],
  ['danger text on a cream button', 'danger', ['cream-hi', 'cream']],
  ['honey chip', 'honey-ink', ['honey-soft']],
];

describe('contrast of the v2 pairs', () => {
  it.each(TEXT)('%s: text ≥ 4.5:1', (_, fg, bgs) => {
    for (const bg of bgs) expect(pair(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('the translucent HUD keeps its text ≥ 4.5:1 over water and sand', () => {
    for (const under of ['island-water', 'island-sand', 'surface-0']) {
      const hud = solid('hud', color(under));
      expect(contrast(solid('on-espresso'), hud), under).toBeGreaterThanOrEqual(4.5);
      expect(contrast(solid('on-espresso-muted'), hud), under).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('teal as text or icon on the cream surfaces ≥ 4.5:1', () => {
    for (const bg of ['surface-0', 'card']) expect(pair('teal', bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('a button lip is visible against the page (graphics ≥ 3:1)', () => {
    expect(pair('clay-lip', 'surface-0')).toBeGreaterThanOrEqual(3);
    expect(pair('teal-lip', 'surface-0')).toBeGreaterThanOrEqual(3);
  });
});
