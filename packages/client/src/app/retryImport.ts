/**
 * A dynamic import that tries again after a dropped request (compat audit r1 M2: two failed fetches of the match
 * screen's code in a row showed «Щось зламалось» on a bad network). Browsers fetch a failed module again on the next
 * import(), so a short wait and a new call are enough. The last error goes on to the crash boundary as before.
 */
export async function retryImport<T>(
  load: () => Promise<T>,
  waitsMs: readonly number[] = [1000, 3000],
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (const wait of waitsMs) {
    try {
      return await load();
    } catch {
      await sleep(wait);
    }
  }
  return load();
}
