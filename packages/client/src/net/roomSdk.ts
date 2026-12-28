/**
 * The Colyseus SDK in a chunk of its own: about a third of the code the hub needed, and only a room uses it. The hub
 * opens without it; the first join brings it (app/warmUp.ts has usually fetched the file by then).
 */
import {
  importOrReloadOnce,
  RELOADED_FOR_CODE,
  reloadPage,
  retryImport,
} from '../app/retryImport.ts';
import { keepInTabOverReload, tabStorage } from '../app/storage.ts';

type Sdk = typeof import('@colyseus/sdk');

const load = (): Promise<Sdk> => import('@colyseus/sdk');

let resumeSearch: string | null = null;

/** The query that opens the room being joined again (`?room=`, `?call=`), should the page have to reload; or null. */
export function resumeAfterReload(search: string | null): void {
  resumeSearch = search;
}

/** An invite link leaves the address bar before its join, so it goes back there for the reloaded page to follow. */
function reloadIntoRoom(): Promise<void> {
  if (resumeSearch !== null) history.replaceState(null, '', location.pathname + resumeSearch);
  return reloadPage();
}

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
  reload: () => unknown = reloadIntoRoom,
  waitsMs?: readonly number[],
): Promise<Sdk> {
  try {
    const sdk = await retryImport(importSdk, waitsMs);
    // The reload worked: the match screen's code may have its own.
    tabStorage().removeItem(RELOADED_FOR_CODE);
    return sdk;
  } catch (e) {
    if (!(await answers())) throw e;
    return importOrReloadOnce(importSdk, tabStorage(), keepInTabOverReload, reload, []);
  }
}
