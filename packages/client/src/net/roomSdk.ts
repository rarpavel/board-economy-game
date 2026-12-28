/**
 * The Colyseus SDK in a chunk of its own: about a third of the code the hub needed, and only a room uses it. The hub
 * opens without it; the first join brings it (app/warmUp.ts has usually fetched the file by then).
 */
import { importOrReloadOnce, reloadPage, retryImport } from '../app/retryImport.ts';
import { keepInTabOverReload, tabStorage } from '../app/storage.ts';

type Sdk = typeof import('@colyseus/sdk');

const load = (): Promise<Sdk> => import('@colyseus/sdk');

/** The site answers: the page can be reloaded without ending on the browser's own error page. */
async function siteAnswers(): Promise<boolean> {
  try {
    return (await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

/**
 * A failed load rejects like a join that could not reach the server («Немає зв'язку…»), so the callers' own retries
 * go on. WebKit and older Firefox never fetch a failed module again (retryImport.ts): once the site answers while the
 * module still fails, the page reloads, once, as for the match screen's code.
 */
export async function roomSdk(
  importSdk: () => Promise<Sdk> = load,
  answers: () => Promise<boolean> = siteAnswers,
  reload: () => unknown = reloadPage,
  waitsMs?: readonly number[],
): Promise<Sdk> {
  try {
    return await retryImport(importSdk, waitsMs);
  } catch (e) {
    if (!(await answers())) throw e;
    return importOrReloadOnce(importSdk, tabStorage(), keepInTabOverReload, reload, []);
  }
}
