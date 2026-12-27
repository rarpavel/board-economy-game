// @vitest-environment jsdom
/**
 * Scenario audit r5 group 2 M-1 (З387): «Суперник вийшов · Грати далі» that arrives during an auction waits behind it,
 * so the lot and its seconds stay in view; alone it is shown at once.
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUEUED, useSlotQueue, type SlotQueue } from './slotQueue.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSlotQueue and «Грати далі»', () => {
  let host: HTMLDivElement;
  let root: Root;
  let queue: SlotQueue;
  function Panel() {
    const ref = useRef<HTMLDivElement>(null);
    queue = useSlotQueue(true, ref);
    return (
      <div ref={ref}>
        <div className="card-slot" />
        <div className="action-bar" />
      </div>
    );
  }
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Panel />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const add = async (where: string, html: string): Promise<Element> => {
    const box = host.querySelector(where);
    if (box === null) throw new Error(where);
    const t = document.createElement('template');
    t.innerHTML = html;
    const el = t.content.firstElementChild;
    if (el === null) throw new Error(html);
    await act(async () => {
      box.append(el);
      await Promise.resolve();
    });
    return el;
  };
  const shown = (e: Element) => !e.hasAttribute(QUEUED);
  const PLAY_ON =
    '<section class="rl-card" data-testid="play-on"><h3>Суперник вийшов</h3></section>';

  it('arriving during an auction, it waits behind the lot', async () => {
    const auction = await add(
      '.card-slot',
      '<section class="auction-card"><h3>Торги</h3></section>',
    );
    const playOn = await add('.card-slot', PLAY_ON);
    expect(shown(auction)).toBe(true);
    expect(shown(playOn)).toBe(false);
    expect(queue.total).toBe(2);
    expect(queue.nextName).toBe('Суперник вийшов');
  });

  it('waits behind an incoming offer too', async () => {
    const offer = await add(
      '.card-slot',
      '<section class="trade-card incoming"><h3>Пропозиція</h3></section>',
    );
    const playOn = await add('.card-slot', PLAY_ON);
    expect(shown(offer)).toBe(true);
    expect(shown(playOn)).toBe(false);
  });

  it('alone, or over a card that only informs, it is shown', async () => {
    const hint = await add(
      '.card-slot',
      '<section class="rl-card hint-card"><h3>Порада</h3></section>',
    );
    const playOn = await add('.card-slot', PLAY_ON);
    expect(shown(playOn)).toBe(true);
    expect(shown(hint)).toBe(false);
  });

  it('once the auction is over, it shows', async () => {
    const auction = await add(
      '.card-slot',
      '<section class="auction-card"><h3>Торги</h3></section>',
    );
    const playOn = await add('.card-slot', PLAY_ON);
    await act(async () => {
      auction.remove();
      await Promise.resolve();
    });
    expect(shown(playOn)).toBe(true);
  });
});
