import { describe, expect, it } from 'vitest';
import { retryImport } from './retryImport.ts';

const noSleep = (): Promise<void> => Promise.resolve();

describe('retryImport', () => {
  it('returns the module after failed tries', async () => {
    let calls = 0;
    const load = (): Promise<string> =>
      ++calls < 3 ? Promise.reject(new Error('net')) : Promise.resolve('m');
    await expect(retryImport(load, [1, 1], noSleep)).resolves.toBe('m');
    expect(calls).toBe(3);
  });

  it('gives the last error after every try failed', async () => {
    let calls = 0;
    const load = (): Promise<string> => Promise.reject(new Error(`net ${++calls}`));
    await expect(retryImport(load, [1, 1], noSleep)).rejects.toThrow('net 3');
  });

  it('does not wait when the first try works', async () => {
    const waits: number[] = [];
    const sleep = (ms: number): Promise<void> => {
      waits.push(ms);
      return Promise.resolve();
    };
    await retryImport(() => Promise.resolve(1), [1000, 3000], sleep);
    expect(waits).toEqual([]);
  });
});
