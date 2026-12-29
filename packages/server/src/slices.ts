/**
 * Long computations in slices (#127): a whole journal replayed at once holds the process for tens of milliseconds, and
 * with it every other match of this process. A generator that yields between its steps runs here a few milliseconds
 * at a time, with the event loop free in between; `runAll` runs the same generator in one go.
 */

/** Longest stretch of one slice, ms: short against the 50 ms the room clock ticks at. */
const SLICE_MS = 5;

export function runAll<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done === true) return r.value;
  }
}

/** The computations wait for each other: slices of several matches that end together would add up in one turn. */
let queue: Promise<unknown> = Promise.resolve();

export function runInSlices<T>(steps: Generator<void, T>): Promise<T> {
  const run = queue.then(() => slices(steps));
  queue = run.catch(() => undefined);
  return run;
}

async function slices<T>(steps: Generator<void, T>): Promise<T> {
  for (;;) {
    await new Promise<void>((next) => setImmediate(next));
    const until = performance.now() + SLICE_MS;
    do {
      const r = steps.next();
      if (r.done === true) return r.value;
    } while (performance.now() < until);
  }
}
