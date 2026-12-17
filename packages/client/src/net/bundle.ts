/**
 * One bundle per build (#72 decision 5, D164): a running match finishes on the server build that started it. When a
 * deploy leaves this tab's match on an older server, the rejoin answers 426 with that server's build; the tab moves
 * to the copy of the client kept for it at `/b/<build>/` and finishes the match there. Between matches a tab on such
 * a copy goes back to `/`, the current client.
 */

/** This client's build: the release commit of the deploy (`VITE_RELEASE`, as for Sentry); `dev` locally. */
export const CLIENT_BUILD: string = import.meta.env.VITE_RELEASE ?? 'dev';

const SHA = /^[0-9a-f]{7,40}$/;

/** The server build named in a 426 refusal (`…; build=<sha>`), or null (an older server names none). */
export function buildFromRefusal(e: unknown): string | null {
  const message = (e as { message?: unknown } | null)?.message;
  if (typeof message !== 'string') return null;
  const m = /; build=([0-9a-f]{7,40})$/.exec(message);
  return m?.[1] ?? null;
}

/**
 * Where to finish the match: the copy for `matchBuild`, or null when there is none to go to (no build named, a dev
 * server, the same build as this client, or this page already is that copy).
 */
export function matchBundleUrl(
  matchBuild: string | null,
  clientBuild: string,
  here: Pick<Location, 'pathname' | 'search' | 'origin'>,
): string | null {
  if (matchBuild === null || !SHA.test(matchBuild) || matchBuild === clientBuild) return null;
  const path = `/b/${matchBuild}/`;
  if (here.pathname.startsWith(path)) return null;
  return `${here.origin}${path}${here.search}`;
}

/** A page served from a per-build copy (`/b/<build>/`): it goes back to `/` once no match holds it there. */
export function onBuildCopy(baseUrl: string): boolean {
  return /^\/b\/[0-9a-f]{7,40}\/$/.test(baseUrl);
}

/**
 * Moves the tab to the copy of its match's build if the 426 names one and that copy is still published (14 days);
 * resolves true when the page is leaving. Otherwise the caller shows «update».
 */
export async function followMatchBuild(
  e: unknown,
  fetchFn: typeof fetch = fetch,
  here: Location = location,
): Promise<boolean> {
  const url = matchBundleUrl(buildFromRefusal(e), CLIENT_BUILD, here);
  if (url === null) return false;
  try {
    const res = await fetchFn(url, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  here.assign(url);
  return true;
}
