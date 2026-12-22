// @vitest-environment jsdom
/**
 * Re-audit r5 i3 M2: «Здатися» with 9 levels: the hold let go at its cap while the levels still fell, and the results
 * came 0.63 s into the finale. The finale's wait now counts from the board settling.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINALE_FALLBACK_MS, finaleMs, useFinalePlayed } from './boardHold.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let played = false;

function Probe({ finished, settled }: { finished: boolean; settled: boolean }) {
  played = useFinalePlayed(finished, settled, 'normal');
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const render = (finished: boolean, settled: boolean): void =>
  act(() => root.render(<Probe finished={finished} settled={settled} />));
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

describe('the results after the finale (r5 i3 M2)', () => {
  it('wait for the board to settle, then the whole finale', () => {
    render(true, false);
    wait(finaleMs('normal') + 3_000);
    expect(played).toBe(false);
    render(true, true);
    wait(finaleMs('normal') - 1);
    expect(played).toBe(false);
    wait(1);
    expect(played).toBe(true);
  });

  it('stay once shown, whatever the board does next', () => {
    render(true, true);
    wait(finaleMs('normal'));
    render(true, false);
    expect(played).toBe(true);
  });

  it('come anyway when the board never settles', () => {
    render(true, false);
    wait(finaleMs('normal') + FINALE_FALLBACK_MS);
    expect(played).toBe(true);
  });

  it('are not shown before the match ends', () => {
    render(false, true);
    wait(60_000);
    expect(played).toBe(false);
  });
});
