// @vitest-environment jsdom
/** Issue 120 decision 6: the «Твій хід» notice survives its effect running again (StrictMode, a remount). */
import { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: () => Promise.resolve(null) },
}));
vi.mock('./worker.ts', () => ({ pushSupported: () => true }));

const { useYourTurnNotice } = await import('./useYourTurnNotice.ts');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Shown {
  body: string;
  closed: boolean;
  close: () => void;
}

/** A worker registration whose notification list answers slower than it shows one, as on a busy machine. */
function slowRegistration(): { shown: Shown[]; reg: unknown } {
  const shown: Shown[] = [];
  const later = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const reg = {
    showNotification: async (_title: string, o: { body: string }) => {
      await later(1);
      for (const n of shown) n.closed = true;
      const n: Shown = {
        body: o.body,
        closed: false,
        close: () => {
          n.closed = true;
        },
      };
      shown.push(n);
    },
    getNotifications: async () => {
      await later(10);
      return shown.filter((n) => !n.closed);
    },
  };
  return { shown, reg };
}

function Probe({ myTurn }: { myTurn: boolean }) {
  useYourTurnNotice(myTurn, 'Твій хід');
  return null;
}

describe('useYourTurnNotice', () => {
  let restore: (() => void) | null = null;
  beforeEach(() => {
    const vis = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    vi.stubGlobal('Notification', { permission: 'granted' });
    restore = () => {
      delete (document as { visibilityState?: unknown }).visibilityState;
      if (vis !== undefined) Object.defineProperty(Document.prototype, 'visibilityState', vis);
      vi.unstubAllGlobals();
    };
  });
  afterEach(() => restore?.());

  it('keeps the notice when the effect runs again before an earlier close has finished', async () => {
    const { shown, reg } = slowRegistration();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: () => Promise.resolve(reg) },
    });
    const root = createRoot(document.createElement('div'));
    // StrictMode mounts the effect, cleans it up and runs it again, as a remount on the own turn does.
    await act(async () => {
      root.render(
        <StrictMode>
          <Probe myTurn />
        </StrictMode>,
      );
    });
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(shown.filter((n) => !n.closed).map((n) => n.body)).toEqual(['Твій хід']);
    await act(async () => root.unmount());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(shown.filter((n) => !n.closed)).toEqual([]);
  });
});
