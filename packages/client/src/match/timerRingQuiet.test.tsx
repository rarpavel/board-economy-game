// @vitest-environment jsdom
/**
 * Scenario audit r2 group 7 M-3: the ring is an ARIA timer with live off, so a live region around it (the action bar,
 * the role pick) does not read the countdown every second; the digits and the label stay readable.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TimerRing } from './TimerRing.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('timer ring in a live region (scenario r2 g7 M-3)', () => {
  it('is a timer outside the live region, digits and label readable', () => {
    act(() =>
      root.render(<TimerRing msLeft={20_000} receivedAt={performance.now()} label="Хід" />),
    );
    const sec = host.querySelector('.sec');
    expect(sec?.textContent).toMatch(/\d/);
    const ring = host.querySelector('[data-testid="timer"]');
    expect(ring?.getAttribute('role')).toBe('timer');
    expect(ring?.getAttribute('aria-live')).toBe('off');
    expect(sec?.closest('[aria-hidden="true"]')).toBeNull();
    expect(host.querySelector('.timer-label')?.closest('[aria-hidden="true"]')).toBeNull();
  });
});
