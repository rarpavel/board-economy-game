/** #127: a long computation in slices gives the same result and lets the event loop run in between. */
import { expect, it } from 'vitest';
import { runAll, runInSlices } from './slices.ts';

function* sum(n: number, stepMs: number): Generator<void, number> {
  let total = 0;
  for (let i = 1; i <= n; i++) {
    const until = performance.now() + stepMs;
    while (performance.now() < until);
    total += i;
    yield;
  }
  return total;
}

it('gives what one go gives, with the event loop free between slices', async () => {
  expect(runAll(sum(40, 0))).toBe(820);
  let ticks = 0;
  const tick = setInterval(() => (ticks += 1), 1);
  expect(await runInSlices(sum(40, 2))).toBe(820);
  clearInterval(tick);
  // 80 ms of work in slices of about 5 ms.
  expect(ticks).toBeGreaterThanOrEqual(5);
});

it('several at once take turns: their slices do not add up', async () => {
  let longest = 0;
  let last = performance.now();
  let watching = true;
  const watch = (): void => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (watching) setImmediate(watch);
  };
  setImmediate(watch);
  const all = await Promise.all(Array.from({ length: 20 }, () => runInSlices(sum(10, 2))));
  watching = false;
  expect(all).toEqual(Array.from({ length: 20 }, () => 55));
  // Together 20 first slices would hold the loop for 100 ms; the margin is for a busy CI machine.
  expect(longest).toBeLessThan(60);
});

it('an error rejects its own run and lets the next one go', async () => {
  function* broken(): Generator<void, number> {
    yield* sum(5, 2);
    throw new Error('late');
  }
  await expect(runInSlices(broken())).rejects.toThrow('late');
  expect(await runInSlices(sum(3, 0))).toBe(6);
});
