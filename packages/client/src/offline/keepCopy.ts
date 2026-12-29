/**
 * Keeps a copy of the game on the device, so it opens without a network (spec §25 З980, D1245). Runs after the warm-up
 * (app/warmUp.ts), which has fetched nearly all of it already: the browser's cache answers, and little is loaded twice.
 * The service worker reads the copy only when the network gives nothing (serve.ts).
 */
import { COPY_PAGE, COPY_PREFIX } from './serve.ts';

export interface KeepHost {
  /** The page's own document: its main script names the build. */
  readonly doc: Document;
  /** Files this page has loaded (fonts and pictures its scripts ask for), as paths. */
  readonly loaded: () => readonly string[];
  /** Directory of the player's field pack, ending in `/`; null when this build has no packs. */
  readonly pack: string | null;
  /** Another field's pack: the unfinished device match may be on it, and a new build starts a new copy (З942). */
  readonly savedPack?: string | null;
  /** Small pictures of every field for the hub's picker (З942). */
  readonly thumbs?: readonly string[];
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
  readonly caches: Pick<CacheStorage, 'keys' | 'open' | 'delete'>;
}

const SOUND = /\.(mp3|ogg|m4a|aac|wav|opus)$/;

const mainScript = (doc: Document): string | null =>
  doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;

/** Everything the built page names: scripts, styles, the English texts and the lists of `#warm-files`. */
export function pageFiles(doc: Document): string[] {
  const files = new Set<string>();
  const add = (v: unknown): void => {
    if (typeof v === 'string' && v.startsWith('/assets/')) files.add(v);
  };
  for (const s of doc.querySelectorAll('script[src]')) add(s.getAttribute('src'));
  for (const l of doc.querySelectorAll('link[href]')) add(l.getAttribute('href'));
  add(doc.querySelector('meta[name="en-texts"]')?.getAttribute('content'));
  const lists: unknown = JSON.parse(doc.getElementById('warm-files')?.textContent ?? '{}');
  for (const list of Object.values(lists as Record<string, unknown>))
    if (Array.isArray(list)) list.forEach(add);
  return [...files];
}

/** Files of a pack by its manifest; sound stays out. */
function packFiles(manifest: unknown): string[] {
  const files = (manifest as { output?: { files?: Record<string, unknown> } }).output?.files ?? {};
  return Object.keys(files).filter((f) => !SOUND.test(f));
}

/** False when nothing was kept: no built page, or a deploy came in between (the next visit keeps that build). */
export async function keepCopy(host: KeepHost): Promise<boolean> {
  const main = mainScript(host.doc);
  // The dev server's page has no built files.
  if (main === null || !main.startsWith('/assets/')) return false;
  const name = `${COPY_PREFIX}${main.slice('/assets/'.length)}`;
  const cache = await host.caches.open(name);
  const add = async (url: string): Promise<Response> => {
    const had = await cache.match(url, { ignoreVary: true });
    if (had !== undefined) return had;
    const res = await host.fetch(url);
    if (!res.ok) throw new Error(`offline copy: ${url} answered ${res.status}`);
    await cache.put(url, res.clone());
    return res;
  };
  const addPack = async (pack: string): Promise<void> => {
    const url = `${pack}manifest.json`;
    const had = await cache.match(url, { ignoreVary: true });
    const res = had ?? (await host.fetch(url));
    if (!res.ok) throw new Error(`offline copy: ${url} answered ${res.status}`);
    const manifest: unknown = await res.clone().json();
    await Promise.all(packFiles(manifest).map((f) => add(`${pack}${f}`)));
    // Last: a field counts as kept by its manifest (field.ts), so half a pack must not have one.
    if (had === undefined) await cache.put(url, res);
  };
  // The field first: a player who already has the page may have picked another one since.
  if (host.pack !== null) await addPack(host.pack);
  // Without these the game still opens, only plainer, so a missing one does not leave the player without a copy.
  if (host.savedPack != null) await addPack(host.savedPack).catch(() => undefined);
  await Promise.allSettled((host.thumbs ?? []).map(add));
  if ((await cache.match(COPY_PAGE, { ignoreVary: true })) === undefined) {
    const loaded = host.loaded().filter((f) => f.startsWith('/assets/') && !SOUND.test(f));
    await Promise.all([...new Set([...pageFiles(host.doc), ...loaded])].map(add));
    const res = await host.fetch(COPY_PAGE, { cache: 'no-cache' });
    const html = res.ok ? await res.text() : '';
    if (!html.includes(`"${main}"`)) {
      await host.caches.delete(name);
      return false;
    }
    await cache.put(
      COPY_PAGE,
      new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    );
  }
  for (const old of await host.caches.keys())
    if (old.startsWith(COPY_PREFIX) && old !== name) await host.caches.delete(old);
  return true;
}
