// @vitest-environment jsdom
/**
 * Scenario audit r2 group 7 M-3: the ring's digits are hidden from screen readers, so a live region around it (the
 * action bar, the role pick) does not read the countdown every second; the label stays readable.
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
  it('hides the digits and keeps the label', () => {
    act(() =>
      root.render(<TimerRing msLeft={20_000} receivedAt={performance.now()} label="Хід" />),
    );
    const sec = host.querySelector('.sec');
    expect(sec?.textContent).toMatch(/\d/);
    expect(sec?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(host.querySelector('.timer-label')?.closest('[aria-hidden="true"]')).toBeNull();
  });
});
