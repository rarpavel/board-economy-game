// Compat audit r2 N2: one failed skin request no longer leaves the match without names and buildings.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRetrying } from './loadSkin.ts';

const noSleep = (): Promise<void> => Promise.resolve();

function answers(...steps: (number | 'drop')[]): { calls: () => number } {
  let n = 0;
  vi.stubGlobal('fetch', () => {
    const step = steps[Math.min(n++, steps.length - 1)] ?? 'drop';
    return step === 'drop'
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(new Response('x', { status: step }));
  });
  return { calls: () => n };
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchRetrying', () => {
  it('tries again after a server error and a dropped connection', async () => {
    const f = answers(503, 'drop', 200);
    const res = await fetchRetrying('/m.json', [1, 1], noSleep);
    expect(res.status).toBe(200);
    expect(f.calls()).toBe(3);
  });

  it('returns a 404 at once', async () => {
    const f = answers(404, 200);
    expect((await fetchRetrying('/m.json', [1, 1], noSleep)).status).toBe(404);
    expect(f.calls()).toBe(1);
  });

  it('returns the last answer after every try failed', async () => {
    const f = answers(503);
    expect((await fetchRetrying('/m.json', [1, 1], noSleep)).status).toBe(503);
    expect(f.calls()).toBe(3);
  });

  it('waits the given times between tries', async () => {
    answers(503, 503, 200);
    const waits: number[] = [];
    await fetchRetrying('/m.json', [1000, 3000], (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(waits).toEqual([1000, 3000]);
  });
});
