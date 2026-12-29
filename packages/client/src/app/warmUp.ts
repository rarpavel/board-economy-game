/**
 * З600: what the first match needs beyond the hub (the room SDK, the match screen with PixiJS, the board's pictures
 * and the first frame of the player's field) is fetched while the player is still on the hub, so «Почати» does not
 * wait for a megabyte on a phone's network. Only into the browser's cache, by plain requests: nothing runs, and a
 * request that fails costs nothing (a failed `import()` would, retryImport.ts). A tab that stays open over a deploy
 * has its own build's files by then too.
 */
import { SHEET } from '../board/pieceArt.ts';
import { savedDeviceSkin } from '../device/deviceMatch.ts';
import { hubArt, packBase } from '../skin/hubArt.ts';
import { freeFields, roomSkinPref } from '../skin/roomSkin.ts';

export interface WarmHost {
  /** Text of `#warm-files` (scripts/warmFiles.ts), or null: the dev server and tests have none. */
  readonly list: string | null;
  /** The browser asks to save traffic (Data Saver): only what the player opens is loaded. */
  readonly saveData: boolean;
  /** Pictures of the board that the hub's own code names, so the list does not. */
  readonly pictures: readonly string[];
  /** Directory of the pack the player's rooms use, ending in `/`; null when this build has no packs. */
  readonly pack: string | null;
  readonly fetch: (url: string) => Promise<Response>;
  /** Resolves when the screen on show has its own pictures and fonts. */
  readonly settled: () => Promise<void>;
  /** The match screen's code and styles are all in the cache. */
  readonly onMatch: () => void;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function field(v: unknown, key: string): unknown {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[key] : undefined;
}

/**
 * Files of the pack's first frame, then the portraits of the role pick, by the pack's manifest. Not verified here: the bytes only go to the cache, and loadSkin.ts
 * checks the signature and every hash when the match reads them.
 */
export function firstPackFiles(manifest: unknown): string[] {
  const assets = field(field(manifest, 'output'), 'assets');
  const files = new Set<string>();
  const roles = field(manifest, 'roles');
  const portraits = Object.values(typeof roles === 'object' && roles !== null ? roles : {}).map(
    (role) => field(role, 'portrait'),
  );
  for (const id of [...strings(field(manifest, 'firstFrame')), ...strings(portraits)]) {
    const place = field(assets, id);
    for (const f of strings([field(place, 'file'), field(place, 'sheet')])) files.add(f);
  }
  return [...files];
}

/** The whole body, so the browser keeps it; null when it did not come. */
async function body(fetchFn: WarmHost['fetch'], url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetchFn(url);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function warmUp(host: WarmHost): Promise<void> {
  if (host.list === null || host.saveData) return;
  const list: unknown = JSON.parse(host.list);
  await host.settled();
  const get = (url: string): Promise<ArrayBuffer | null> => body(host.fetch, url);
  // One group after another: a player who starts early waits for the code first, not for pictures.
  await Promise.all(strings(field(list, 'room')).map(get));
  const match = await Promise.all(strings(field(list, 'match')).map(get));
  if (!match.includes(null)) host.onMatch();
  await Promise.all([...strings(field(list, 'pictures')), ...host.pictures].map(get));
  if (host.pack !== null) await warmPack(host.fetch, host.pack);
}

/** The manifest of the pack in the directory `pack` (ending in `/`) and the files of its first frame. */
export async function warmPack(fetchFn: WarmHost['fetch'], pack: string): Promise<void> {
  const manifest = await body(fetchFn, `${pack}manifest.json`);
  if (manifest === null) return;
  const parsed: unknown = JSON.parse(new TextDecoder().decode(manifest));
  await Promise.all(firstPackFiles(parsed).map((f) => body(fetchFn, `${pack}${f}`)));
}

let hurry: () => void = () => undefined;
const hurried = new Promise<void>((r) => {
  hurry = r;
});
let matchCached: () => void = () => undefined;
const matchInCache = new Promise<void>((r) => {
  matchCached = r;
});

/**
 * A room is being opened: the match's files no longer wait for the hub's fonts and pictures. Resolves once the match
 * screen's code is in the cache, so it can be read in before the match starts; never when it did not all come.
 */
export function matchSoon(): Promise<void> {
  hurry();
  return matchInCache;
}

/** The screen's fonts and pictures first, at most this long. */
const SETTLE_MAX_MS = 4000;

async function screenSettled(): Promise<void> {
  const pictures = [...document.images]
    .filter((i) => !i.complete)
    .map(
      (i) =>
        new Promise<void>((r) => {
          i.addEventListener('load', () => r(), { once: true });
          i.addEventListener('error', () => r(), { once: true });
        }),
    );
  await Promise.race([
    Promise.all([document.fonts.ready, ...pictures]),
    new Promise((r) => setTimeout(r, SETTLE_MAX_MS)),
    hurried,
  ]);
}

const lowFetch = (url: string): Promise<Response> => fetch(url, { priority: 'low' });

/** The first warm-up, settled once it is over; null before it starts and where nothing is warmed. */
let first: Promise<void> | null = null;
const warmed = new Set<string>();

let started = false;

/** Once per page, from the first screen a player who may play sees (Gate.tsx). */
export function startWarmUp(): void {
  if (started) return;
  started = true;
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  const list = document.getElementById('warm-files')?.textContent ?? null;
  const saveData = connection?.saveData === true;
  if (list === null || saveData) return;
  const pack = packBase(roomSkinPref());
  if (pack !== null) warmed.add(pack);
  first = warmUp({
    list,
    saveData,
    pictures: [SHEET.url],
    pack,
    fetch: lowFetch,
    settled: screenSettled,
    onMatch: () => matchCached(),
  }).catch(() => undefined);
  void first.then(() => keepOffline(pack));
}

/** З980: then the copy that opens the game without a network. Only where the service worker that reads it runs. */
async function keepOffline(pack: string | null): Promise<void> {
  if (import.meta.env.BASE_URL !== '/' || typeof caches === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  try {
    const { keepCopy } = await import('../offline/keepCopy.ts');
    const saved = savedDeviceSkin();
    await keepCopy({
      doc: document,
      loaded: () => [
        SHEET.url,
        ...performance
          .getEntriesByType('resource')
          .map((r) => new URL(r.name))
          .filter((u) => u.origin === location.origin)
          .map((u) => u.pathname),
      ],
      pack,
      savedPack: saved === null ? null : packBase(saved),
      thumbs: freeFields().map((f) => hubArt(f, 'thumb')),
      fetch: (url, init) => fetch(url, { priority: 'low', ...init }),
      caches,
    });
  } catch {
    // No network any more or no room on the device: the next visit tries again.
  }
}

/**
 * З630: another field than the one the first warm-up took: the player picked it in «Скіни», or a friend's room plays
 * on it. Its first frame comes to the cache too, so the match does not start on a board without pictures.
 */
export async function warmField(skin: string): Promise<void> {
  if (first === null) return;
  const pack = packBase(skin);
  if (pack === null || warmed.has(pack)) return;
  warmed.add(pack);
  await first;
  await warmPack(lowFetch, pack).catch(() => undefined);
}
