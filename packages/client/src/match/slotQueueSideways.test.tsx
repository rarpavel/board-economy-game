// @vitest-environment jsdom
/**
 * Re-audit r5 u2 M1: held sideways, an open trade draft hid «Кинути» when the own turn came. Beside a draft the first
 * roll counts as a decision; the draft waits behind it, and the roll shows again once the draft is gone.
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUEUED, useSlotQueue, type SlotQueue } from './slotQueue.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSlotQueue held sideways', () => {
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

  it('the roll comes first, the draft waits; once the draft goes the roll shows', async () => {
    const draft = await add(
      '.card-slot',
      '<div class="trade-card trade-draft" data-testid="trade-draft"><h3>Обмін</h3></div>',
    );
    const roll = await add('.action-bar', '<button class="turn-go">Кинути</button>');
    expect(shown(roll)).toBe(true);
    expect(shown(draft)).toBe(false);
    expect([queue.pos, queue.total]).toEqual([2, 2]);
    await act(async () => queue.next());
    expect(shown(draft)).toBe(true);
    expect(shown(roll)).toBe(false);
    await act(async () => {
      draft.remove();
      await Promise.resolve();
    });
    expect(shown(roll)).toBe(true);
  });

  it('without a draft a lone roll is no card', async () => {
    const roll = await add('.action-bar', '<button class="turn-go">Кинути</button>');
    expect(shown(roll)).toBe(true);
    expect(queue.total).toBe(0);
  });
});
