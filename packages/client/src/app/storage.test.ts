// @vitest-environment jsdom
// Compat audit r1 H2 (blocked site data = blank page) and M4 (full storage loses the first-launch steps).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceStorage, resetStoragesForTest, tabStorage } from './storage.ts';

function blocked(): Storage {
  const no = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  return {
    length: 0,
    key: no,
    getItem: no,
    setItem: no,
    removeItem: no,
    clear: no,
  };
}

function full(): Storage {
  const data = new Map<string, string>([['old', 'x']]);
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: () => {
      throw new DOMException('quota', 'QuotaExceededError');
    },
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
  };
}

afterEach(() => resetStoragesForTest());

describe('device and tab storage', () => {
  it('uses the real storages when the browser allows them', () => {
    deviceStorage().setItem('k', 'v');
    tabStorage().setItem('t', 'w');
    expect(localStorage.getItem('k')).toBe('v');
    expect(sessionStorage.getItem('t')).toBe('w');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('keeps the page going when the storage is blocked', () => {
    resetStoragesForTest(blocked(), blocked());
    for (const s of [deviceStorage(), tabStorage()]) {
      expect(s.getItem('k')).toBeNull();
      s.setItem('k', 'v');
      expect(s.getItem('k')).toBe('v');
      expect(s.length).toBe(1);
      expect(s.key(0)).toBe('k');
      s.removeItem('k');
      expect(s.getItem('k')).toBeNull();
    }
  });

  it('keeps a refused write in the page, over the stale device value', () => {
    const backing = full();
    resetStoragesForTest(backing, null);
    const s = deviceStorage();
    expect(s.getItem('old')).toBe('x');
    expect(() => s.setItem('old', 'y')).not.toThrow();
    expect(s.getItem('old')).toBe('y');
    // The stale device value must not come back after a reload.
    expect(backing.getItem('old')).toBeNull();
    s.setItem('new', 'z');
    expect(s.getItem('new')).toBe('z');
    expect(s.length).toBe(2);
    s.removeItem('old');
    expect(s.getItem('old')).toBeNull();
  });

  it("lets another tab's newer write win over a page copy", () => {
    resetStoragesForTest();
    const s = deviceStorage();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    s.setItem('k', 'page');
    expect(s.getItem('k')).toBe('page');
    localStorage.setItem('k', 'tab'); // the other tab's write, as this tab sees it
    window.dispatchEvent(new StorageEvent('storage', { key: 'k', storageArea: localStorage }));
    expect(s.getItem('k')).toBe('tab');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('works with no storage at all', () => {
    resetStoragesForTest(null, null);
    expect(() => deviceStorage().setItem('a', 'b')).not.toThrow();
    expect(deviceStorage().getItem('a')).toBe('b');
  });
});
