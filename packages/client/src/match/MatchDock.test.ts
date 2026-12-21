// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { pressKey } from './MatchDock.tsx';

describe('pressKey (dock slots press the panel buttons, redesign M1)', () => {
  it('presses an enabled button found by data-key, also when it is not shown', () => {
    document.body.innerHTML = '<button data-key="trade" style="display:none">Обмін</button>';
    const click = vi.fn();
    document.querySelector('button')?.addEventListener('click', click);
    expect(pressKey(document, 'trade')).toBe(true);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('leaves a disabled or missing button alone', () => {
    document.body.innerHTML =
      '<button data-key="trade" aria-disabled="true">Обмін</button><button data-key="reactions" disabled>Реакції</button>';
    expect(pressKey(document, 'trade')).toBe(false);
    expect(pressKey(document, 'reactions')).toBe(false);
    expect(pressKey(document, 'build')).toBe(false);
  });
});
