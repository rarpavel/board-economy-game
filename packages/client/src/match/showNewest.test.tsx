// @vitest-environment jsdom
/**
 * Re-audit r5 u4 M1, u2 M2: on a short phone every change in an open trade draft scrolled the card slot to its bottom,
 * so the list the player was picking from left the screen. A new card still shows its bottom (D207, issue 107).
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useShowNewest } from './useMatchFrame.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let slot: HTMLDivElement | null = null;

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  useShowNewest(true, [ref]);
  return (
    <div
      ref={(el) => {
        ref.current = el;
        slot = el;
      }}
    >
      <div className="trade-card trade-draft">
        <ul className="picks" />
      </div>
    </div>
  );
}

/** jsdom lays nothing out: the slot's height is its children count × 100 px, its view 200 px. */
function layOut(el: HTMLElement): void {
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  Object.defineProperty(el, 'scrollHeight', {
    configurable: true,
    get: () => el.querySelectorAll('li, .card').length * 100 + 300,
  });
}

const flush = (): Promise<void> =>
  act(async () => {
    await new Promise<void>((r) => setTimeout(r, 0));
  });

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Probe />));
  if (slot === null) throw new Error('no slot');
  layOut(slot);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  slot = null;
});

describe('the card slot and an open trade draft', () => {
  it('a change inside the draft keeps the scroll where the player left it', async () => {
    const s = slot as HTMLDivElement;
    s.scrollTop = 40;
    s.querySelector('.picks')?.append(document.createElement('li'));
    await flush();
    expect(s.scrollTop).toBe(40);
  });

  it('a new card in the slot still shows its bottom', async () => {
    const s = slot as HTMLDivElement;
    s.scrollTop = 0;
    const card = document.createElement('div');
    card.className = 'card';
    s.append(card);
    await flush();
    expect(s.scrollTop).toBe(400);
  });
});
