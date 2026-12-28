/**
 * One bundle per build (#72 decision 5, D164): a running match finishes on the server build that started it. When a
 * deploy leaves this tab's match on an older server, the rejoin answers 426 with that server's build; the tab moves
 * to the copy of the client kept for it at `/b/<build>/` and finishes the match there. Between matches a tab on such
 * a copy goes back to `/`, the current client.
 */

import { bundledSite } from '../app/siteOrigin.ts';
import { saveSeat, type StoredSeat } from './connection.ts';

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
  search: string = here.search,
): string | null {
  if (matchBuild === null || !SHA.test(matchBuild) || matchBuild === clientBuild) return null;
  const path = `/b/${matchBuild}/`;
  if (here.pathname.startsWith(path)) return null;
  return `${here.origin}${path}${search}`;
}

/** Network audit r7 M3 (spec §25 З394): the server build the last room named (`build`); null = none yet. */
let lastServerBuild: string | null = null;

export function noteServerBuild(build: string): void {
  lastServerBuild = build;
}

export function serverBuildSeen(): string | null {
  return lastServerBuild;
}

/** The pairs `<client build>><server build>` this tab already reloaded for, comma-separated (no loop). */
export const RELOADED_FOR_BUILD_KEY = 'rollisle.reloadedForBuild';

/**
 * Network audit r7 M3: the server build to reload the page for, between matches: a release other than this client's
 * (an emergency rollback, or a rollout while the tab stayed open). Null on a per-build copy (it goes back to `/` on
 * its own), with a dev build on either side, or the same build.
 */
export function reloadBuild(
  seen: string | null,
  clientBuild: string,
  baseUrl: string,
): string | null {
  if (seen === null || !SHA.test(seen) || !SHA.test(clientBuild) || seen === clientBuild)
    return null;
  return onBuildCopy(baseUrl) ? null : seen;
}

/** At most this many pairs are kept (two slots of a rollout, a rollback and one more). */
const RELOADED_PAIRS_KEPT = 8;

/**
 * Network audit r7 M3: whether to reload for `server`, at most once per pair of builds in this tab, so two slots that
 * name different builds, or a page that comes back the same from the cache, never loop. `next` is the mark to keep.
 */
export function reloadOnce(
  stored: string | null,
  client: string,
  server: string,
): { readonly reload: boolean; readonly next: string } {
  const pair = `${client}>${server}`;
  const pairs = (stored ?? '').split(',').filter((p) => p !== '');
  if (pairs.includes(pair)) return { reload: false, next: pairs.join(',') };
  return { reload: true, next: [...pairs, pair].slice(-RELOADED_PAIRS_KEPT).join(',') };
}

/** A page served from a per-build copy (`/b/<build>/`): it goes back to `/` once no match holds it there. */
export function onBuildCopy(baseUrl: string): boolean {
  return /^\/b\/[0-9a-f]{7,40}\/$/.test(baseUrl);
}

/**
 * Moves the tab to the copy of its match's build if the 426 names one and that copy is still published (14 days);
 * resolves true when the page is leaving. Otherwise the caller shows «update». `search` replaces the page's query:
 * a code join passes `?room=<code>` so that the copy opens the same room (network audit r3 H1).
 */
export async function followMatchBuild(
  e: unknown,
  fetchFn: typeof fetch = fetch,
  here: Location = location,
  search?: string,
): Promise<boolean> {
  const site = bundledSite();
  if (site !== null) return openSiteClient(site, here, search ?? here.search);
  const url = matchBundleUrl(buildFromRefusal(e), CLIENT_BUILD, here, search ?? here.search);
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

/** How long the app waits for the site's page before it says that the game was updated. */
const SITE_WAIT_MS = 20_000;

/**
 * ADR 0011: the client inside an app cannot be replaced by a deploy, so once the server speaks another protocol version
 * the app opens the site's client in the same window; the shell carries both storages over (apps/ios Shell.swift), so
 * it is the same player and seat. A match on a still older server goes on from there as in a browser. False when the
 * page is still here after a while: the site did not open.
 */
async function openSiteClient(site: string, here: Location, search: string): Promise<boolean> {
  here.assign(`${site}/${search}`);
  await new Promise((r) => setTimeout(r, SITE_WAIT_MS));
  return false;
}

/** How a room opened from the hub is found again on another build's client copy (network audit r3 H1). */
export interface Resume {
  readonly seat?: StoredSeat;
  readonly code?: string;
  /** Nothing the copy could reopen: stay on this page. */
  readonly stay?: boolean;
  /** A «Покликати друга» link: the copy opens it from `?call=` (network audit r4 M3). */
  readonly call?: string;
}

/** The query that opens the same room or call link on a fresh page. */
export function resumeQuery(resume: Resume | undefined): string | undefined {
  if (resume?.code !== undefined) return `?room=${encodeURIComponent(resume.code)}`;
  if (resume?.call !== undefined) return `?call=${encodeURIComponent(resume.call)}`;
  return undefined;
}

/**
 * Network audit r3 H1: any join that the server refused with 426 follows the match's build, not only a rejoin of a
 * stored seat. The seat goes to the tab's storage first (the copy rejoins it on load), a code or a call link goes in
 * the query (the copy opens it as an invite link). Resolves true when the page is leaving.
 */
export async function followWithResume(
  e: unknown,
  resume: Resume | undefined,
  storage: Storage,
  fetchFn: typeof fetch = fetch,
  here: Location = location,
): Promise<boolean> {
  // A client inside an app is too old for any room, not only for this one: it goes to the site's all the same.
  if (resume?.stay === true && bundledSite() === null) return false;
  if (resume?.seat !== undefined) saveSeat(storage, resume.seat);
  return followMatchBuild(e, fetchFn, here, resumeQuery(resume));
}
