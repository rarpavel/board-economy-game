// @vitest-environment jsdom
/**
 * UI re-audit r6 H1 (spec §25 З239, D499): held sideways on the own turn, «Обмін» opened an empty panel. The draft and
 * the roll entered the queue together and the roll counted as newer. The roll was on screen first: it is the older card,
 * and the draft the player just opened shows.
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUEUED, useSlotQueue, type SlotQueue } from './slotQueue.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSlotQueue held sideways, draft opened on the own turn', () => {
  let host: HTMLDivElement;
  let root: Root;
  let queue: SlotQueue;
  function Panel() {
    const ref = useRef<HTMLDivElement>(null);
    queue = useSlotQueue(true, ref);
    return (
      <main className="screen match frame phoneLandscape">
        <div ref={ref}>
          <div className="card-slot" />
          <div className="action-bar" />
        </div>
      </main>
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

  it('shows the draft opened while «Кинути» is on screen; «далі» turns to the roll', async () => {
    const roll = await add('.action-bar', '<button class="turn-go">Кинути</button>');
    expect(queue.total).toBe(0);
    const draft = await add(
      '.card-slot',
      '<div class="trade-card trade-draft" data-testid="trade-draft"><h3>Обмін: Бот 1</h3></div>',
    );
    expect(shown(draft)).toBe(true);
    expect(shown(roll)).toBe(false);
    expect([queue.pos, queue.total]).toEqual([2, 2]);
    expect(queue.nextName).toBe('Кинути');
    await act(async () => queue.next());
    expect(shown(roll)).toBe(true);
    expect(shown(draft)).toBe(false);
  });
});
