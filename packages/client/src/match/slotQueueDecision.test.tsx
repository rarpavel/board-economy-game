// @vitest-environment jsdom
/**
 * Re-audit r3 (i2 M5, u4 M10, u2 L12): a cell picked on the board waits behind a decision; a trade draft the player
 * opened is shown first even over one; the row names the card «далі» turns to.
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUEUED, useSlotQueue, type SlotQueue } from './slotQueue.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSlotQueue and decisions', () => {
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

  it('a cell picked during the buy card waits behind it, and the row names it', async () => {
    const buy = await add(
      '.action-bar',
      '<section class="rl-card buy-card"><h3>Купівля</h3></section>',
    );
    const cell = await add(
      '.card-slot',
      '<div class="cell-card in-slot"><section><h3>Комуналка</h3></section></div>',
    );
    expect(shown(buy)).toBe(true);
    expect(shown(cell)).toBe(false);
    expect([queue.pos, queue.total]).toEqual([1, 2]);
    expect(queue.nextName).toBe('Комуналка');
    await act(async () => queue.next());
    expect(shown(cell)).toBe(true);
    expect(queue.nextName).toBe('Купівля');
  });

  it('without a decision a picked cell shows first', async () => {
    const hint = await add('.card-slot', '<aside class="hint-card"><h3>Порада</h3></aside>');
    const cell = await add('.card-slot', '<div class="cell-card in-slot"><h3>Порт</h3></div>');
    expect(shown(cell)).toBe(true);
    expect(shown(hint)).toBe(false);
    expect(queue.nextName).toBe('Порада');
  });

  it('a trade draft opened during a decision shows first', async () => {
    const jail = await add(
      '.action-bar',
      '<section class="rl-card" data-testid="jail-card"><h3>Карантин</h3></section>',
    );
    const draft = await add(
      '.card-slot',
      '<div class="trade-card trade-draft"><h3>Обмін: Бот 1</h3></div>',
    );
    expect(shown(draft)).toBe(true);
    expect(shown(jail)).toBe(false);
    expect(queue.nextName).toBe('Карантин');
  });

  it('a card without a heading has no name', async () => {
    await add('.action-bar', '<section class="rl-card buy-card"><h3>Купівля</h3></section>');
    await add('.card-slot', '<aside class="hint-card"></aside>');
    expect(queue.nextName).toBeNull();
  });
});
