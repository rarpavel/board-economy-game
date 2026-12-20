// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onMatchKey } from './matchKeys.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

const press = (code: string, shiftKey = false, shortcuts = true): boolean =>
  onMatchKey(new KeyboardEvent('keydown', { code, shiftKey, cancelable: true }), document, {
    shortcuts,
  });

describe('zoom keys (issue 103 decision 4)', () => {
  it('Equal (also with Shift for «+») and Minus press the zoom buttons', () => {
    document.body.innerHTML =
      '<button data-key="zoomIn">+</button><button data-key="zoomOut">−</button>';
    const zoomIn = vi.fn();
    const zoomOut = vi.fn();
    document.querySelector('[data-key=zoomIn]')?.addEventListener('click', zoomIn);
    document.querySelector('[data-key=zoomOut]')?.addEventListener('click', zoomOut);
    expect(press('Equal', true)).toBe(true);
    expect(press('NumpadAdd')).toBe(true);
    expect(press('Minus')).toBe(true);
    expect(zoomIn).toHaveBeenCalledTimes(2);
    expect(zoomOut).toHaveBeenCalledTimes(1);
  });

  it('does nothing with shortcuts off or without the buttons (phone)', () => {
    expect(press('Equal')).toBe(false);
    document.body.innerHTML = '<button data-key="zoomIn">+</button>';
    expect(press('Equal', false, false)).toBe(false);
  });
});
