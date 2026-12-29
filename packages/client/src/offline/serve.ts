/**
 * What the service worker answers from the device's copy of the game (spec §25 З980, D1245). The network always goes
 * first and a new version is never held back: the copy (keepCopy.ts) is read only when the network gives nothing.
 * Shared by the worker and the page, so it imports nothing.
 */

/** One cache per build: `rl-offline-<name of the page's main script>`. */
export const COPY_PREFIX = 'rl-offline-';
/** The page itself in the copy, whatever address of the app was opened. Written last: a copy without it is unfinished. */
export const COPY_PAGE = '/';

/**
 * An address the app's page answers (deploy/playtest/Caddyfile: `/`, `/r/…`, `/league`…), so without a network the copy
 * of the page opens. Not a file, not the server, not a client of an older build (net/bundle.ts).
 */
export function isAppPage(path: string): boolean {
  if (/^\/(b|game|api|assets|skins)(\/|$)/.test(path)) return false;
  return !(path.split('/').at(-1) ?? '').includes('.');
}

/** Files that never change under their name: the build's own and the skin packs'. */
export function isKeptFile(path: string): boolean {
  return /^\/(assets|skins)\/.+/.test(path);
}

export interface Ask {
  readonly method: string;
  readonly mode: string;
  /** The request names a byte range (sound): the copy has whole files only. */
  readonly range: boolean;
  readonly url: string;
}

export interface ServeHost {
  readonly origin: string;
  readonly onLine: () => boolean;
  readonly copies: Pick<CacheStorage, 'keys' | 'open'>;
}

/** Any copy that holds `url`; a finished one is the only one there is but for the moment a new build is being kept. */
async function fromCopy(host: ServeHost, url: string): Promise<Response | undefined> {
  try {
    for (const name of (await host.copies.keys()).filter((n) => n.startsWith(COPY_PREFIX))) {
      const hit = await (await host.copies.open(name)).match(url, { ignoreVary: true });
      if (hit !== undefined) return hit;
    }
  } catch {
    // No Cache Storage: as if there were no copy.
  }
  return undefined;
}

export class OfflineCopy {
  private readonly host: ServeHost;
  /**
   * Whether the last page came from the copy, so its files are looked for there too. Null: the browser stopped the idle
   * worker and started it again, so it does not know; the copy then stands by for files until the next page.
   */
  private cut: boolean | null = null;

  constructor(host: ServeHost) {
    this.host = host;
  }

  /** A worker just installed: the page on screen came from the network. */
  installed(): void {
    this.cut = false;
  }

  /**
   * The answer, or null: the request is none of the worker's business and goes as if there were no worker. With a
   * network that is every request but the page itself.
   */
  answer(ask: Ask, network: () => Promise<Response>): Promise<Response> | null {
    if (ask.method !== 'GET' || ask.range) return null;
    const url = new URL(ask.url);
    if (url.origin !== this.host.origin) return null;
    if (ask.mode === 'navigate') return isAppPage(url.pathname) ? this.page(network) : null;
    if (!isKeptFile(url.pathname) || (this.host.onLine() && this.cut === false)) return null;
    return this.networkOr(network, url.pathname);
  }

  private async page(network: () => Promise<Response>): Promise<Response> {
    let kept = false;
    const res = await this.networkOr(network, COPY_PAGE, () => (kept = true));
    this.cut = kept;
    return res;
  }

  /** A site that is down answers 5xx (or its proxy does): the copy stands in for that as for no answer at all. */
  private async networkOr(
    network: () => Promise<Response>,
    path: string,
    onKept?: () => void,
  ): Promise<Response> {
    let failure: unknown;
    let res: Response | null = null;
    try {
      res = await network();
      if (res.status < 500) return res;
    } catch (e) {
      failure = e;
    }
    const kept = await fromCopy(this.host, path);
    if (kept !== undefined) {
      onKept?.();
      return kept;
    }
    if (res !== null) return res;
    throw failure;
  }
}
