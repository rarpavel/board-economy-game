// @vitest-environment jsdom
/** Round 2 H6: the phone's card slot shows one card; the others wait behind «1 з 2 · Далі в черзі». */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUEUED, shownCard, useSlotQueue, type SlotQueue } from './slotQueue.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('shownCard', () => {
  it('the newest urgent card, else the newest; the chosen one while it is there', () => {
    expect(shownCard([], null)).toBe(-1);
    const cards = [
      { arrived: 1, urgent: true },
      { arrived: 2, urgent: false },
      { arrived: 3, urgent: false },
    ];
    expect(shownCard(cards, null)).toBe(0);
    expect(shownCard([...cards, { arrived: 4, urgent: true }], null)).toBe(3);
    expect(shownCard(cards.slice(1), null)).toBe(1);
    expect(shownCard(cards, 2)).toBe(1);
    expect(shownCard(cards, 9)).toBe(0);
  });
});

describe('useSlotQueue', () => {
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

  it('a draft over the buy card waits for nothing; the buy card waits behind it, and «далі» turns back', async () => {
    const buy = await add('.action-bar', '<div class="rl-card buy-card"></div>');
    expect(shown(buy)).toBe(true);
    expect(queue.total).toBe(1);
    const panel = await add(
      '.card-slot',
      '<section class="trade-panel"><div class="trade-open"></div></section>',
    );
    expect(queue.total).toBe(1);
    const draft = await add('.trade-panel', '<div class="trade-card trade-draft"></div>');
    expect(shown(draft)).toBe(true);
    expect(shown(buy)).toBe(false);
    expect([queue.pos, queue.total]).toEqual([2, 2]);
    await act(async () => queue.next());
    expect(shown(buy)).toBe(true);
    expect(shown(draft)).toBe(false);
    expect([queue.pos, queue.total]).toEqual([1, 2]);
    // A hint that comes now waits behind the player's choice.
    const hint = await add('.card-slot', '<aside class="hint-card"></aside>');
    expect(shown(hint)).toBe(false);
    expect(shown(buy)).toBe(true);
    expect(queue.total).toBe(3);
    // A card drawn again (same test id, the old one gone) keeps its place and the choice.
    const choice = await add(
      '.card-slot',
      '<div class="event-card choice" data-testid="choice-card"></div>',
    );
    expect(shown(choice)).toBe(true);
    await act(async () => queue.next());
    expect(shown(choice)).toBe(false);
    const shownBefore = [buy, draft, hint].find(shown);
    await act(async () => {
      const again = document.createElement('div');
      again.className = 'event-card choice';
      again.setAttribute('data-testid', 'choice-card');
      choice.replaceWith(again);
      await Promise.resolve();
    });
    expect(shownBefore !== undefined && shown(shownBefore)).toBe(true);
    await act(async () => {
      host.querySelector('[data-testid="choice-card"]')?.remove();
      await Promise.resolve();
    });
    await act(async () => {
      draft.remove();
      buy.remove();
      await Promise.resolve();
    });
    expect(shown(hint)).toBe(true);
    expect(queue.total).toBe(1);
    void panel;
  });
});
