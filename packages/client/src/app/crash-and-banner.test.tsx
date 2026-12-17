// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CrashBoundary } from './CrashBoundary.tsx';
import { OldBrowserBanner } from './OldBrowserBanner.tsx';
import { deviceStorage } from './storage.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OLD =
  'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.0.0 Safari/537.36';
const NEW =
  'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  deviceStorage().removeItem('rl.oldBrowserDismissed');
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(node: React.ReactNode): void {
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
}

describe('old-browser banner (#128 decision 3)', () => {
  it('shows below the floor, never on a supported browser, and stays dismissed', () => {
    render(<OldBrowserBanner userAgent={NEW} />);
    expect(host.querySelector('[data-testid="old-browser"]')).toBeNull();
    render(<OldBrowserBanner userAgent={OLD} key="old" />);
    const banner = host.querySelector('[data-testid="old-browser"]');
    expect(banner?.textContent).toContain('Цей браузер застарий');
    act(() => banner?.querySelector('button')?.click());
    expect(host.querySelector('[data-testid="old-browser"]')).toBeNull();
    render(<OldBrowserBanner userAgent={OLD} key="again" />);
    expect(host.querySelector('[data-testid="old-browser"]')).toBeNull();
  });
});

describe('crash boundary (#74)', () => {
  it('a render error shows the reload screen instead of a blank page', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Boom(): never {
      throw new Error('boom');
    }
    render(
      <CrashBoundary>
        <Boom />
      </CrashBoundary>,
    );
    expect(host.querySelector('[data-testid="crash"]')?.textContent).toContain('Щось зламалось');
    expect(host.querySelector('button')?.textContent).toBe('Перезавантажити');
    spy.mockRestore();
  });
});
