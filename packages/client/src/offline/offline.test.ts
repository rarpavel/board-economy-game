// @vitest-environment jsdom
/** Spec §25 З980, D1245: the copy of the game on the device and when the service worker reads it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keepCopy, type KeepHost } from './keepCopy.ts';
import { COPY_PREFIX, isAppPage, isKeptFile, OfflineCopy, type Ask } from './serve.ts';

const ORIGIN = 'https://play.test';

/** Cache Storage as far as the copy uses it. */
class Copies {
  readonly all = new Map<string, Map<string, Response>>();
  keys(): Promise<string[]> {
    return Promise.resolve([...this.all.keys()]);
  }
  delete(name: string): Promise<boolean> {
    return Promise.resolve(this.all.delete(name));
  }
  open(name: string): Promise<Cache> {
    const files = this.all.get(name) ?? new Map<string, Response>();
    this.all.set(name, files);
    return Promise.resolve({
      match: (url: string) => Promise.resolve(files.get(url)?.clone()),
      put: (url: string, res: Response) => {
        files.set(url, res);
        return Promise.resolve();
      },
    } as unknown as Cache);
  }
}

const page = (main: string): string =>
  `<html><head><script type="module" crossorigin src="/assets/${main}"></script>` +
  `<link rel="stylesheet" href="/assets/a.css"><link rel="icon" href="/favicon.svg">` +
  `<meta name="en-texts" content="/assets/en.js"></head><body>` +
  `<script type="application/json" id="warm-files">{"match":["/assets/m.js"],"offline":["/assets/d.js"]}</script>` +
  `</body></html>`;

let copies: Copies;
let asked: string[];
let site: (url: string) => Response;
const host = (main: string): KeepHost => ({
  doc: new DOMParser().parseFromString(page(main), 'text/html'),
  loaded: () => ['/assets/font.woff2', '/assets/sea.mp3', '/api/me'],
  pack: '/skins/ua/1/',
  fetch: (url) => {
    asked.push(url);
    return Promise.resolve(site(url));
  },
  caches: copies as unknown as KeepHost['caches'],
});

beforeEach(() => {
  copies = new Copies();
  asked = [];
  site = (url) =>
    url === '/'
      ? new Response(page('one.js'))
      : url.endsWith('manifest.json')
        ? new Response('{"output":{"files":{"board.webp":{},"sea.ogg":{}}}}')
        : new Response(url);
});

describe('keepCopy', () => {
  it('keeps what the page, its lists and the field name, without sound', async () => {
    expect(await keepCopy(host('one.js'))).toBe(true);
    expect([...(copies.all.get(`${COPY_PREFIX}one.js`)?.keys() ?? [])].sort()).toEqual([
      '/',
      '/assets/a.css',
      '/assets/d.js',
      '/assets/en.js',
      '/assets/font.woff2',
      '/assets/m.js',
      '/assets/one.js',
      '/skins/ua/1/board.webp',
      '/skins/ua/1/manifest.json',
    ]);
    asked = [];
    expect(await keepCopy(host('one.js'))).toBe(true);
    expect(asked).toEqual([]);
  });

  it('a new build takes the place of the old one', async () => {
    await keepCopy(host('one.js'));
    site = (url) => new Response(url === '/' ? page('two.js') : '{}');
    await keepCopy(host('two.js'));
    expect([...copies.all.keys()]).toEqual([`${COPY_PREFIX}two.js`]);
  });

  it('a deploy in between or a missing file never spoils the copy that works', async () => {
    await keepCopy(host('one.js'));
    // The page on screen is `two`, the site already gives `one`.
    expect(await keepCopy(host('two.js'))).toBe(false);
    site = (url) => new Response('', { status: url === '/assets/m.js' ? 404 : 200 });
    await expect(keepCopy({ ...host('three.js'), pack: null })).rejects.toThrow('404');
    expect(copies.all.get(`${COPY_PREFIX}one.js`)?.has('/')).toBe(true);
    expect(copies.all.get(`${COPY_PREFIX}three.js`)?.has('/')).toBe(false);
  });

  it('the dev server has nothing to keep', async () => {
    const doc = new DOMParser().parseFromString(
      '<script type="module" src="/src/main.tsx">',
      'text/html',
    );
    expect(await keepCopy({ ...host('one.js'), doc })).toBe(false);
    expect(copies.all.size).toBe(0);
  });
});

describe('the service worker', () => {
  const ask = (path: string, over: Partial<Ask> = {}): Ask => ({
    method: 'GET',
    mode: path.includes('.') ? 'cors' : 'navigate',
    range: false,
    url: `${ORIGIN}${path}`,
    ...over,
  });
  const down = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
  let onLine: boolean;
  let sw: OfflineCopy;
  beforeEach(async () => {
    onLine = true;
    sw = new OfflineCopy({ origin: ORIGIN, onLine: () => onLine, copies: copies as never });
    sw.installed();
    await keepCopy(host('one.js'));
  });
  const text = async (r: Promise<Response> | null): Promise<string> => (await r)?.text() ?? '';

  it('with a network the page is the site’s and nothing else is touched', async () => {
    expect(await text(sw.answer(ask('/'), () => Promise.resolve(new Response('new'))))).toBe('new');
    const network = vi.fn(down);
    expect(sw.answer(ask('/assets/m.js'), network)).toBeNull();
    expect(sw.answer(ask('/api/me'), network)).toBeNull();
    expect(network).not.toHaveBeenCalled();
  });

  it('without one the page and its files come from the copy, also at a link', async () => {
    onLine = false;
    expect(await text(sw.answer(ask('/r/ABCDEF'), down))).toContain('one.js');
    expect(await text(sw.answer(ask('/assets/m.js'), down))).toBe('/assets/m.js');
    await expect(sw.answer(ask('/assets/none.js'), down)).rejects.toThrow('Failed to fetch');
  });

  it('a site that is down opens the copy, and its files follow while the device is online', async () => {
    const bad = (): Promise<Response> => Promise.resolve(new Response('bad', { status: 502 }));
    expect(await text(sw.answer(ask('/'), bad))).toContain('one.js');
    expect(await text(sw.answer(ask('/assets/m.js'), down))).toBe('/assets/m.js');
    expect(await text(sw.answer(ask('/assets/m.js'), bad))).toBe('/assets/m.js');
    await sw.answer(ask('/'), () => Promise.resolve(new Response('new')));
    expect(sw.answer(ask('/assets/m.js'), down)).toBeNull();
  });

  it('a worker the browser started again does not know, so the copy stands by', async () => {
    const again = new OfflineCopy({ origin: ORIGIN, onLine: () => true, copies: copies as never });
    expect(await text(again.answer(ask('/assets/m.js'), down))).toBe('/assets/m.js');
    expect(
      await text(again.answer(ask('/assets/m.js'), () => Promise.resolve(new Response('new')))),
    ).toBe('new');
  });

  it('with no copy the answer is what it was', async () => {
    copies.all.clear();
    await expect(sw.answer(ask('/'), down)).rejects.toThrow('Failed to fetch');
    const bad = (): Promise<Response> => Promise.resolve(new Response('bad', { status: 502 }));
    expect(await text(sw.answer(ask('/'), bad))).toBe('bad');
  });

  it('leaves alone other origins, writes, ranges, files, the server and older builds', () => {
    onLine = false;
    expect(sw.answer({ ...ask('/'), url: 'https://else.test/' }, down)).toBeNull();
    expect(sw.answer(ask('/', { method: 'POST' }), down)).toBeNull();
    expect(sw.answer(ask('/assets/sea.mp3', { range: true }), down)).toBeNull();
    for (const p of ['/b/abc/', '/api/auth/callback/x', '/game/x', '/auth-return.html', '/assets'])
      expect(isAppPage(p)).toBe(false);
    for (const p of ['/', '/r/ABC', '/league/', '/shop/checkout/1'])
      expect(isAppPage(p)).toBe(true);
    expect(isKeptFile('/sw.js')).toBe(false);
  });
});
