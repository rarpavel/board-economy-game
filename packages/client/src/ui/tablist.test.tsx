// @vitest-environment jsdom
/** Issue 105 (Z12): the sheet's tabs are a tablist that arrow keys walk, only the selected tab in the Tab order. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InlineSheet } from './InlineSheet.tsx';
import { nextTab } from './tablist.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('nextTab', () => {
  it('wraps on the arrows and jumps on Home/End', () => {
    expect(nextTab('ArrowRight', 2, 3)).toBe(0);
    expect(nextTab('ArrowLeft', 0, 3)).toBe(2);
    expect(nextTab('Home', 2, 3)).toBe(0);
    expect(nextTab('End', 0, 3)).toBe(2);
    expect(nextTab('Enter', 0, 3)).toBeNull();
    expect(nextTab('ArrowRight', 0, 0)).toBeNull();
  });
});

function Harness({ locked = false }: { locked?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('a');
  return (
    <InlineSheet
      open={open}
      onToggle={() => setOpen((o) => !o)}
      summary="Місце 2"
      handleLabel="Дії"
      tabs={[
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
      ]}
      tab={tab}
      onTab={(id) => {
        if (!locked) setTab(id);
      }}
    >
      <p>{tab}</p>
    </InlineSheet>
  );
}

describe('InlineSheet', () => {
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

  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const key = (el: Element, k: string) =>
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    });

  it('handle toggles aria-expanded and names the panel', () => {
    act(() => root.render(<Harness />));
    const handle = host.querySelector<HTMLButtonElement>('.rl-handle');
    expect(handle?.getAttribute('aria-expanded')).toBe('false');
    act(() => handle?.click());
    expect(handle?.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(handle?.getAttribute('aria-controls') ?? '');
    expect(panel?.hidden).toBe(false);
  });

  it('arrow keys select and focus the next tab; only the selected one is tabbable', () => {
    act(() => root.render(<Harness />));
    act(() => host.querySelector<HTMLButtonElement>('.rl-handle')?.click());
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    const first = tabs()[0];
    if (first === undefined) throw new Error('no tab');
    first.focus();
    key(first, 'ArrowRight');
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    key(tabs()[1] as Element, 'End');
    expect(document.activeElement).toBe(tabs()[2]);
    key(tabs()[2] as Element, 'ArrowRight');
    expect(document.activeElement).toBe(tabs()[0]);
    const panel = host.querySelector('[role="tabpanel"]');
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs()[0]?.id);
    expect(panel?.textContent).toBe('a');
  });

  it('a refused switch keeps focus on the selected tab', () => {
    act(() => root.render(<Harness locked />));
    act(() => host.querySelector<HTMLButtonElement>('.rl-handle')?.click());
    const first = tabs()[0];
    if (first === undefined) throw new Error('no tab');
    first.focus();
    key(first, 'ArrowRight');
    expect(tabs()[0]?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabs()[0]);
  });
});
