// @vitest-environment jsdom
/** Scenario audit r2 group 7 M-2: `data-text-grown` marks 120 % and up, beside `data-text-large` from 150 %. */
import { describe, expect, it } from 'vitest';
import { applyTextScale } from './textScale.ts';

describe('data-text-grown', () => {
  it('is on from 120 % and off below', () => {
    const root = document.createElement('html');
    applyTextScale(110, root);
    expect(root.hasAttribute('data-text-grown')).toBe(false);
    applyTextScale(120, root);
    expect(root.hasAttribute('data-text-grown')).toBe(true);
    expect(root.hasAttribute('data-text-large')).toBe(false);
    applyTextScale(200, root);
    expect(root.hasAttribute('data-text-grown')).toBe(true);
    applyTextScale(100, root);
    expect(root.hasAttribute('data-text-grown')).toBe(false);
  });
});
