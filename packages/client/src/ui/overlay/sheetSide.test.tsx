// @vitest-environment jsdom
/** Round 2 audit u2 L9: `placement="side"` opens the sheet as a panel at the right edge, with no grab bar or drag. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SheetOverlay } from './SheetOverlay.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

const show = (placement?: 'bottom' | 'side'): void =>
  act(() =>
    root.render(
      <SheetOverlay
        open
        onClose={() => undefined}
        title="Menu"
        closeLabel="Close"
        testId="s"
        {...(placement === undefined ? {} : { placement })}
      >
        body
      </SheetOverlay>,
    ),
  );

describe('sheet placement', () => {
  it('is a bottom sheet with a grab bar by default', () => {
    show();
    const panel = document.querySelector('[data-testid="s"]');
    expect(panel?.closest('.rl-sheet-wrap')?.classList.contains('rl-sheet-side')).toBe(false);
    expect(panel?.querySelector('.rl-grab')).not.toBeNull();
  });

  it('side: a panel without the grab bar', () => {
    show('side');
    const panel = document.querySelector('[data-testid="s"]');
    expect(panel?.closest('.rl-sheet-wrap')?.classList.contains('rl-sheet-side')).toBe(true);
    expect(panel?.querySelector('.rl-grab')).toBeNull();
    expect(panel?.getAttribute('role')).toBe('dialog');
  });
});
