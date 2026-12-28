// @vitest-environment jsdom
/** UI redesign line A: 56 icons in one sprite, Icon draws through <use>, decorative unless labelled. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Icon } from './Icon.tsx';
import { KitSection } from './kit.tsx';
import { ICON_NAMES, ICON_PATHS } from './icons.ts';
import { SPRITE_ID, ensureIconSprite, spriteMarkup, symbolId } from './sprite.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('icon set', () => {
  it('has the 41 icons of the plan plus coin, alert, eye, mute, the 8 reactions and external, mail, code, undo, play, pause, each drawn with path, circle and rect only', () => {
    expect(ICON_NAMES).toHaveLength(58);
    for (const name of ICON_NAMES) {
      const tags = [...ICON_PATHS[name].matchAll(/<(\w+)/g)].map((m) => m[1]);
      expect(tags.length, name).toBeGreaterThan(0);
      expect(new Set(tags), name).toEqual(
        new Set(tags.filter((t) => t === 'path' || t === 'circle' || t === 'rect')),
      );
      expect(ICON_PATHS[name], name).not.toMatch(/fill=|stroke=|style=/);
    }
  });

  it('keeps every coordinate inside the 24 grid', () => {
    for (const name of ICON_NAMES) {
      const attrs = [...ICON_PATHS[name].matchAll(/\b(?:cx|cy|x|y)="([\d.]+)"/g)].map((m) =>
        Number(m[1]),
      );
      for (const v of attrs) expect(v, name).toBeLessThanOrEqual(24);
    }
  });

  it('builds one symbol per icon with the shared stroke', () => {
    const doc = new DOMParser().parseFromString(spriteMarkup(), 'image/svg+xml');
    const symbols = [...doc.querySelectorAll('symbol')];
    expect(symbols.map((s) => s.id)).toEqual(ICON_NAMES.map(symbolId));
    for (const s of symbols) {
      const g = s.querySelector('g');
      expect(g?.getAttribute('stroke')).toBe('currentColor');
      expect(g?.getAttribute('stroke-width')).toBe('2.2');
      expect(g?.getAttribute('stroke-linecap')).toBe('round');
      expect(g?.getAttribute('fill')).toBe('none');
    }
    expect(doc.querySelector('parsererror')).toBeNull();
  });
});

describe('<Icon>', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    document.getElementById(SPRITE_ID)?.remove();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('adds the sprite once however many icons render', () => {
    act(() =>
      root.render(
        <>
          <Icon name="dice" />
          <Icon name="trade" />
          <Icon name="dice" />
        </>,
      ),
    );
    ensureIconSprite();
    expect(document.querySelectorAll(`#${SPRITE_ID}`)).toHaveLength(1);
    expect(document.querySelectorAll(`#${SPRITE_ID} symbol`)).toHaveLength(58);
    const uses = [...host.querySelectorAll('use')].map((u) => u.getAttribute('href'));
    expect(uses).toEqual(['#rl-i-dice', '#rl-i-trade', '#rl-i-dice']);
  });

  it('is decorative by default and named when labelled', () => {
    act(() =>
      root.render(
        <>
          <Icon name="gear" />
          <Icon name="lock" label="Закладено" />
        </>,
      ),
    );
    const [plain, named] = [...host.querySelectorAll('svg')];
    expect(plain?.getAttribute('aria-hidden')).toBe('true');
    expect(plain?.getAttribute('role')).toBeNull();
    expect(named?.getAttribute('role')).toBe('img');
    expect(named?.getAttribute('aria-label')).toBe('Закладено');
    expect(named?.getAttribute('aria-hidden')).toBeNull();
  });

  it('sizes in rem and keeps extra classes', () => {
    act(() => root.render(<Icon name="star" size={28} className="slot-icon" />));
    const svg = host.querySelector('svg');
    expect(svg?.getAttribute('class')).toBe('rl-icon slot-icon');
    expect(svg?.style.width).toBe('1.75rem');
    expect(svg?.style.height).toBe('1.75rem');
  });

  it('kit section lists every icon', () => {
    act(() => root.render(<KitSection />));
    expect(host.querySelector('[data-testid="kit-icon"]')).not.toBeNull();
    expect(host.querySelectorAll('.kit-icons use')).toHaveLength(58);
  });
});
