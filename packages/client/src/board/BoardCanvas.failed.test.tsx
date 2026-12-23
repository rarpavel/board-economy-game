// @vitest-environment jsdom
// Compat audit r2 N3: the renderer did not start (its code failed to load); the board offers a reload where WebGL works.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';

vi.mock('./pixiApp.ts', () => ({
  createBoardApp: () => Promise.reject(new Error('Failed to fetch dynamically imported module')),
  fittedResolution: () => 1,
  lowPowerHere: () => false,
}));
const { BoardCanvas } = await import('./BoardCanvas.tsx');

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
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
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
    await Promise.resolve();
  });
}

const card = (): Element | null => host.querySelector('[data-testid="board-lost"]');

describe('BoardCanvas, renderer failed to start', () => {
  it('offers a reload when the browser has WebGL', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ getExtension: () => null }) as unknown as null,
    );
    await mount();
    expect(card()?.textContent).toContain('Перезавантажити');
  });

  it('shows no card when the browser has no WebGL (a reload would not help)', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    await mount();
    expect(card()).toBeNull();
  });
});
