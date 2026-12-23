// @vitest-environment jsdom
// Compat audit r2 N1: where a failed module is never fetched again, the page reloads once instead of crashing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importOrReloadOnce, refetchFailedScripts, RELOADED_FOR_CODE } from './retryImport.ts';
import { keepInTabOverReload, resetStoragesForTest, tabStorage } from './storage.ts';

const noSleep = (): Promise<void> => Promise.resolve();
const failing = (): Promise<string> => Promise.reject(new Error('net'));
const settled = async (p: Promise<unknown>): Promise<'pending' | 'resolved' | 'rejected'> =>
  Promise.race([
    p.then(
      () => 'resolved' as const,
      () => 'rejected' as const,
    ),
    new Promise<'pending'>((r) => setTimeout(() => r('pending'), 20)),
  ]);

afterEach(() => resetStoragesForTest());

describe('importOrReloadOnce', () => {
  it('reloads once after every try failed and keeps the page from crashing meanwhile', async () => {
    resetStoragesForTest(undefined, window.sessionStorage);
    window.sessionStorage.clear();
    let reloads = 0;
    const p = importOrReloadOnce(
      failing,
      tabStorage(),
      keepInTabOverReload,
      () => reloads++,
      [1],
      noSleep,
    );
    expect(await settled(p)).toBe('pending');
    expect(reloads).toBe(1);
    expect(window.sessionStorage.getItem(RELOADED_FOR_CODE)).toBe('1');
  });

  it('gives the error to the crash screen after the one reload', async () => {
    resetStoragesForTest(undefined, window.sessionStorage);
    window.sessionStorage.setItem(RELOADED_FOR_CODE, '1');
    let reloads = 0;
    const p = importOrReloadOnce(
      failing,
      tabStorage(),
      keepInTabOverReload,
      () => reloads++,
      [1],
      noSleep,
    );
    await expect(p).rejects.toThrow('net');
    expect(reloads).toBe(0);
  });

  it('does not reload when the flag would not outlive the reload (blocked storage)', async () => {
    resetStoragesForTest(undefined, null);
    let reloads = 0;
    const p = importOrReloadOnce(
      failing,
      tabStorage(),
      keepInTabOverReload,
      () => reloads++,
      [1],
      noSleep,
    );
    await expect(p).rejects.toThrow('net');
    expect(reloads).toBe(0);
  });

  it('clears the flag once the code loads', async () => {
    resetStoragesForTest(undefined, window.sessionStorage);
    window.sessionStorage.setItem(RELOADED_FOR_CODE, '1');
    const m = await importOrReloadOnce(
      () => Promise.resolve('m'),
      tabStorage(),
      keepInTabOverReload,
      () => undefined,
      [1],
      noSleep,
    );
    expect(m).toBe('m');
    expect(window.sessionStorage.getItem(RELOADED_FOR_CODE)).toBeNull();
  });
});

describe('refetchFailedScripts', () => {
  it('asks again, past the cache, only for this origin’s scripts that got no body', async () => {
    const entry = (name: string, decodedBodySize: number): PerformanceResourceTiming =>
      Object.create(PerformanceResourceTiming.prototype, {
        name: { value: name },
        decodedBodySize: { value: decodedBodySize },
      }) as PerformanceResourceTiming;
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      entry(`${location.origin}/assets/MatchScreen-a.js`, 0),
      entry(`${location.origin}/assets/index-b.js`, 1200),
      entry(`${location.origin}/assets/MatchScreen-a.css`, 0),
      entry('https://cdn.example/x.js', 0),
    ]);
    const asked: [string, RequestInit | undefined][] = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      asked.push([url, init]);
      return Promise.resolve(new Response(''));
    });
    await refetchFailedScripts();
    expect(asked).toEqual([[`${location.origin}/assets/MatchScreen-a.js`, { cache: 'reload' }]]);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});
