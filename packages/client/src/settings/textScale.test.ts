// @vitest-environment jsdom
/** Issue 107 decision 1: «Розмір тексту» 100–200 % in 10 % steps on the device; ≥150 % marks the root. */
import { describe, expect, it } from 'vitest';
import { applyTextScale, clampTextScale, setTextScale, textScale } from './textScale.ts';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  } as Storage;
}

describe('text scale', () => {
  it('rounds to a 10 % step within 100–200', () => {
    expect(clampTextScale(154)).toBe(150);
    expect(clampTextScale(40)).toBe(100);
    expect(clampTextScale(260)).toBe(200);
    expect(clampTextScale(Number.NaN)).toBe(100);
  });

  it('is 100 until set, then kept', () => {
    const s = memory();
    expect(textScale(s)).toBe(100);
    setTextScale(170, s);
    expect(textScale(s)).toBe(170);
  });

  it('sets --text-scale and, from 150 %, data-text-large', () => {
    const root = document.createElement('html');
    applyTextScale(140, root);
    expect(root.style.getPropertyValue('--text-scale')).toBe('1.4');
    expect(root.hasAttribute('data-text-large')).toBe(false);
    applyTextScale(150, root);
    expect(root.hasAttribute('data-text-large')).toBe(true);
    applyTextScale(100, root);
    expect(root.hasAttribute('data-text-large')).toBe(false);
  });
});
