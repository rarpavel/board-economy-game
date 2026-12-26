// @vitest-environment jsdom
// Compat audit r2 M4: with a blocked or full storage a reload cannot bring the match back, so the cards do not say it.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CrashBoundary } from './CrashBoundary.tsx';
import { matchSurvivesReload, resetStoragesForTest } from './storage.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A storage that keeps what it has and refuses every new write (quota). */
function full(): Storage {
  const s = window.localStorage;
  return {
    get length() {
      return s.length;
    },
    key: (i) => s.key(i),
    getItem: (k) => s.getItem(k),
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
    removeItem: (k) => s.removeItem(k),
    clear: () => s.clear(),
  };
}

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
  resetStoragesForTest();
  vi.restoreAllMocks();
});

function crash(): string {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  function Boom(): never {
    throw new Error('boom');
  }
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CrashBoundary>
          <Boom />
        </CrashBoundary>
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="crash"]')?.textContent ?? '';
}

describe('matchSurvivesReload', () => {
  it('is true when both storages keep writes', () => {
    resetStoragesForTest(window.localStorage, window.sessionStorage);
    expect(matchSurvivesReload()).toBe(true);
    expect(window.localStorage.getItem('rl.reloadProbe')).toBeNull();
  });

  it('is false when either is blocked or full', () => {
    resetStoragesForTest(null, window.sessionStorage);
    expect(matchSurvivesReload()).toBe(false);
    resetStoragesForTest(window.localStorage, null);
    expect(matchSurvivesReload()).toBe(false);
    resetStoragesForTest(full(), window.sessionStorage);
    expect(matchSurvivesReload()).toBe(false);
  });
});

describe('crash screen', () => {
  it('promises the match when a reload can bring it back', () => {
    resetStoragesForTest(window.localStorage, window.sessionStorage);
    expect(crash()).toContain('Партія на сервері ціла');
  });

  it('only offers the reload when it cannot', () => {
    resetStoragesForTest(null, null);
    const text = crash();
    expect(text).toContain('Щось зламалось');
    expect(text).toContain('Перезавантажити');
    expect(text).not.toContain('Партія на сервері ціла');
  });
});
