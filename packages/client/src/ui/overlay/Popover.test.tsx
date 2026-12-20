// @vitest-environment jsdom
/** Line C: Popover placement (flip and clamp) and its non-modal closing rules. */
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Popover, placePopover } from './Popover.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const VIEW = { width: 360, height: 640 };
const SIZE = { width: 200, height: 100 };

describe('placePopover', () => {
  it('goes above when there is room, centred on the anchor', () => {
    const p = placePopover({ top: 300, bottom: 344, left: 130, width: 100 }, SIZE, VIEW, 'top');
    expect(p).toEqual({ side: 'top', top: 190, left: 80, arrow: 100 });
  });

  it('flips below when the top has no room, and back up at the bottom edge', () => {
    expect(
      placePopover({ top: 40, bottom: 84, left: 130, width: 100 }, SIZE, VIEW, 'top').side,
    ).toBe('bottom');
    expect(
      placePopover({ top: 580, bottom: 624, left: 130, width: 100 }, SIZE, VIEW, 'bottom').side,
    ).toBe('top');
  });

  it('clamps to the viewport edge and keeps the arrow on the anchor', () => {
    const p = placePopover({ top: 300, bottom: 344, left: 4, width: 44 }, SIZE, VIEW, 'top');
    expect(p.left).toBe(8);
    expect(p.arrow).toBe(18);
    const r = placePopover({ top: 300, bottom: 344, left: 312, width: 44 }, SIZE, VIEW, 'top');
    expect(r.left).toBe(152);
    expect(r.arrow).toBe(182);
  });

  it('when neither side fits it takes the larger one and stays on screen', () => {
    const p = placePopover(
      { top: 200, bottom: 244, left: 130, width: 100 },
      { width: 200, height: 500 },
      VIEW,
      'top',
    );
    expect(p.side).toBe('bottom');
    expect(p.top).toBe(VIEW.height - 8 - 500);
  });
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Harness() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <button ref={anchor} type="button" data-testid="anchor" onClick={() => setOpen((o) => !o)}>
        a
      </button>
      <button type="button" data-testid="other">
        o
      </button>
      <Popover open={open} anchor={anchor} onClose={() => setOpen(false)} label="Info" testId="pop">
        text
      </Popover>
    </>
  );
}

const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

describe('Popover', () => {
  it('opens as a named non-modal dialog with focus inside; the page stays live', () => {
    act(() => root.render(<Harness />));
    act(() => q('anchor')?.click());
    const pop = q('pop');
    expect(pop?.getAttribute('role')).toBe('dialog');
    expect(pop?.getAttribute('aria-label')).toBe('Info');
    expect(pop?.hasAttribute('aria-modal')).toBe(false);
    expect(document.activeElement).toBe(pop);
    expect(host.hasAttribute('inert')).toBe(false);
  });

  it('Escape closes it and gives focus back to the anchor', () => {
    act(() => root.render(<Harness />));
    act(() => q('anchor')?.click());
    act(() => {
      q('pop')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(q('pop')).toBeNull();
    expect(document.activeElement).toBe(q('anchor'));
  });

  it('a tap outside closes it, a tap inside does not', () => {
    act(() => root.render(<Harness />));
    act(() => q('anchor')?.click());
    act(() => {
      q('pop')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(q('pop')).not.toBeNull();
    act(() => {
      q('other')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(q('pop')).toBeNull();
    expect(document.querySelector('.rl-layer')).toBeNull();
  });

  it('focus moving elsewhere closes it', () => {
    act(() => root.render(<Harness />));
    act(() => q('anchor')?.click());
    act(() => q('other')?.focus());
    expect(q('pop')).toBeNull();
  });
});
