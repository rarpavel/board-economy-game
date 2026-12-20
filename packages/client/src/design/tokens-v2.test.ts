/** UI redesign stage 0: tokens v2 keep every v1 value, add the «Глина і мед 2.0» names, and resolve their references. */
import { describe, expect, it } from 'vitest';
import source from './tokens.json';
import {
  bp,
  colorLayer,
  colorRef,
  colors,
  elevation,
  radius,
  size,
  timing,
  tokensCss,
  zIndex,
} from './tokens.ts';

/** The names the redesign lines (A–E, rl.css of the mockups) write against. */
const V2_COLORS = [
  'espresso',
  'espresso-2',
  'espresso-line',
  'on-espresso',
  'on-espresso-muted',
  'hud',
  'clay-hi',
  'clay',
  'clay-lip',
  'clay-soft',
  'honey-hi',
  'honey',
  'honey-lip',
  'honey-soft',
  'honey-ink',
  'cream-hi',
  'cream',
  'cream-lip',
  'teal-hi',
  'teal',
  'teal-lip',
];

describe('design tokens v2', () => {
  it('every color is a primitive or a semantic role; references point at existing colors', () => {
    const names = source.color.tokens.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of source.color.tokens) {
      expect(['primitive', 'semantic'], t.name).toContain(t.layer);
      const ref = colorRef(t.name);
      if (ref !== undefined) {
        expect(t.layer, `${t.name} refers to ${ref}`).toBe('semantic');
        expect(names, t.name).toContain(ref);
      }
    }
    expect(colorLayer('primitive').length + colorLayer('semantic').length).toBe(names.length);
  });

  it('keeps the v1 values of the colors that became references', () => {
    expect(colors['primary']).toBe('#a84a22');
    expect(colors['primary-soft']).toBe('#f6dccd');
    expect(colors['card']).toBe('#fffdf9');
    expect(tokensCss()).toContain('--primary: var(--clay);');
  });

  it('has the redesign names the component lines use', () => {
    for (const name of V2_COLORS) expect(colors[name], name).toBeDefined();
    for (const name of ['r-xs', 'r-sm', 'r-md', 'r-lg', 'r-xl', 'r-pill']) {
      expect(radius[name], name).toBeDefined();
    }
    expect(Object.keys(elevation)).toEqual(['e1', 'e2', 'e3']);
    expect(size).toMatchObject({
      lip: '5px',
      'lip-hero': '7px',
      'control-sm': '44px',
      'control-hero': '64px',
    });
    for (const name of ['dur-press', 'dur-fast', 'dur-base', 'dur-panel', 'ease-spring']) {
      expect(timing[name], name).toBeDefined();
    }
    const z = Object.values(zIndex).map(Number);
    expect(z).toEqual([...z].sort((a, b) => a - b));
  });

  it('emits every group as a CSS variable, breakpoints only in TS', () => {
    const css = tokensCss();
    for (const name of [...V2_COLORS, 'e2', 'lip', 'z-modal', 'control', 'dur-base']) {
      expect(css, name).toContain(`--${name}:`);
    }
    expect(css).not.toContain('desktop-min-width');
    expect(bp('desktop-min-width')).toBe(1024);
    expect(() => bp('nope')).toThrow();
  });
});
