// @vitest-environment jsdom
// Compat audit r1 M1: a WebGL context that never comes back leaves only water; the board offers a reload.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';

const canvas = document.createElement('canvas');
vi.mock('./pixiApp.ts', () => ({
  createBoardApp: () => Promise.resolve({ canvas, destroy: () => undefined }),
  fittedResolution: () => 1,
  lowPowerHere: () => false,
}));
const { BoardCanvas, LOST_GIVE_UP_MS } = await import('./BoardCanvas.tsx');

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(): Promise<void> {
  await act(async () => {
    root.render(
      <I18nProvider locale="uk">
        <BoardCanvas />
      </I18nProvider>,
    );
    await Promise.resolve();
  });
}

const lostCard = (): Element | null => host.querySelector('[data-testid="board-lost"]');

describe('BoardCanvas, lost WebGL context', () => {
  it('offers a reload when the context does not come back', async () => {
    await mount();
    act(() => void canvas.dispatchEvent(new Event('webglcontextlost')));
    act(() => void vi.advanceTimersByTime(LOST_GIVE_UP_MS - 1));
    expect(lostCard()).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(lostCard()?.textContent).toContain('Перезавантажити');
    expect(lostCard()?.getAttribute('role')).toBe('alert');
    // A late restore takes it away: the board is back.
    act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')));
    expect(lostCard()).toBeNull();
  });

  it('stays quiet when the context comes back in time', async () => {
    await mount();
    act(() => void canvas.dispatchEvent(new Event('webglcontextlost')));
    act(() => void vi.advanceTimersByTime(1000));
    act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')));
    act(() => void vi.advanceTimersByTime(LOST_GIVE_UP_MS * 2));
    expect(lostCard()).toBeNull();
  });
});
