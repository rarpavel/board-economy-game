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

/** Tab flag: this tab already reloaded once after the match screen's code did not load. */
export const RELOADED_FOR_CODE = 'rl.reloadedForCode';

/**
 * Compat audit r2 N1: WebKit and Firefox before 155 remember a module that failed to load and never fetch it again, so
 * `retryImport` alone ends on «Щось зламалось» there. After its last try fails, the page reloads once (the server gives
 * the seat back; `refetchFailedScripts` first, see there); a flag in the tab's sessionStorage stops a loop. Without a sessionStorage that keeps the flag over a
 * reload, or after the one reload, the error goes on to the crash boundary as before. A load that works clears the
 * flag, so a later failure in the same tab may reload again.
 */
export async function importOrReloadOnce<T>(
  load: () => Promise<T>,
  tab: Storage,
  keepsOverReload: (key: string, value: string) => boolean,
  reload: () => unknown,
  waitsMs?: readonly number[],
  sleep?: (ms: number) => Promise<void>,
): Promise<T> {
  try {
    const module = await retryImport(load, waitsMs, sleep);
    tab.removeItem(RELOADED_FOR_CODE);
    return module;
  } catch (e) {
    if (tab.getItem(RELOADED_FOR_CODE) === null && keepsOverReload(RELOADED_FOR_CODE, '1')) {
      void reload();
      // The page is going away; nothing should render the crash screen meanwhile.
      return new Promise<never>(() => {});
    }
    throw e;
  }
}

/**
 * WebKit keeps a script that answered with an error in its memory cache over a reload, so the reloaded page fails on it
 * again without a request (seen in WebKitGTK, r2 N1). A request with `cache: 'reload'` replaces that entry. Only this
 * origin's scripts the page got no body for (failed, or never loaded) are asked again; at most `giveUpMs` is spent.
 */
export async function refetchFailedScripts(giveUpMs = 5000): Promise<void> {
  const failed = performance
    .getEntriesByType('resource')
    .filter(
      (e): e is PerformanceResourceTiming =>
        e instanceof PerformanceResourceTiming &&
        e.decodedBodySize === 0 &&
        /\.js$/.test(new URL(e.name).pathname) &&
        new URL(e.name).origin === location.origin,
    );
  await Promise.race([
    Promise.all(failed.map((e) => fetch(e.name, { cache: 'reload' }).catch(() => undefined))),
    new Promise((r) => setTimeout(r, giveUpMs)),
  ]);
}

/** A reload that first replaces failed scripts in WebKit's cache (`refetchFailedScripts`), for every «Перезавантажити». */
export async function reloadPage(): Promise<void> {
  try {
    await refetchFailedScripts();
  } finally {
    window.location.reload();
  }
}
