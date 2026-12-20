// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

describe('label density store (plan I-L2)', () => {
  it('starts on «Ціни», keeps a choice on the device and tells listeners', async () => {
    localStorage.removeItem('rl.boardLabels');
    vi.resetModules();
    const store = await import('./labelMode.ts');
    expect(store.labelMode()).toBe('prices');
    const seen: string[] = [];
    const off = store.onLabelMode((m) => seen.push(m));
    store.setLabelMode('clean');
    store.setLabelMode('clean');
    off();
    store.setLabelMode('names');
    expect(seen).toEqual(['clean']);
    expect(localStorage.getItem('rl.boardLabels')).toBe('names');
  });

  it('reads the stored choice and ignores a stale value', async () => {
    localStorage.setItem('rl.boardLabels', 'names');
    vi.resetModules();
    expect((await import('./labelMode.ts')).labelMode()).toBe('names');
    localStorage.setItem('rl.boardLabels', 'everything');
    vi.resetModules();
    expect((await import('./labelMode.ts')).labelMode()).toBe('prices');
  });
});
