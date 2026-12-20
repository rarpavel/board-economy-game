// @vitest-environment jsdom
/** Line C: the toast stack: newest first, at most three, timed, held while pointed at, live under a modal. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal.tsx';
import { ToastStack, useToastQueue, TOAST_DURATION, type ToastQueue } from './Toast.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let queue: ToastQueue | null = null;

function Harness({ modal = false }: { modal?: boolean }) {
  const q = useToastQueue();
  queue = q;
  return (
    <>
      <ToastStack toasts={q.toasts} onDismiss={q.dismiss} label="News" testId="t" />
      <Modal open={modal} title="M" actions={<button type="button">x</button>} />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  queue = null;
  delete document.documentElement.dataset['motion'];
});

const texts = (): string[] =>
  Array.from(document.querySelectorAll('[data-testid="t"] li')).map((li) => li.textContent ?? '');
const push = (text: string, options?: Parameters<ToastQueue['push']>[1]): void => {
  act(() => {
    queue?.push(text, options);
  });
};

describe('ToastStack', () => {
  it('one polite live region outside the app, newest first, at most three', () => {
    act(() => root.render(<Harness />));
    const region = document.querySelector('[data-testid="t"]');
    expect(region?.getAttribute('role')).toBe('status');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(host.contains(region)).toBe(false);
    for (const s of ['1', '2', '3', '4']) push(s);
    expect(texts()).toEqual(['4', '3', '2']);
  });

  it('each leaves after its duration; a pointer on it holds the timer', () => {
    act(() => root.render(<Harness />));
    push('a');
    push('b', { duration: 10_000 });
    act(() => vi.advanceTimersByTime(TOAST_DURATION - 1));
    expect(texts()).toEqual(['b', 'a']);
    act(() => vi.advanceTimersByTime(1));
    expect(texts()).toEqual(['b']);
    const b = document.querySelector('[data-testid="t"] li') as HTMLElement;
    act(() => vi.advanceTimersByTime(4000));
    act(() => {
      b.dispatchEvent(
        new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body }),
      );
    });
    act(() => vi.advanceTimersByTime(20_000));
    expect(texts()).toEqual(['b']);
    act(() => {
      b.dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    // 10 s minus the 7 s it ran before the pointer came.
    act(() => vi.advanceTimersByTime(2999));
    expect(texts()).toEqual(['b']);
    act(() => vi.advanceTimersByTime(1));
    expect(texts()).toEqual([]);
  });

  it('tone is a class, the text says the rest', () => {
    act(() => root.render(<Harness />));
    push('+120', { tone: 'gain' });
    expect(document.querySelector('[data-testid="t"] li')?.className).toContain('gain');
  });

  it('stays live while a modal makes the page inert', () => {
    act(() => root.render(<Harness modal />));
    const layer = document.querySelector('[data-testid="t"]')?.closest('.rl-layer');
    expect(host.hasAttribute('inert')).toBe(true);
    expect(layer?.hasAttribute('inert')).toBe(false);
  });
});
