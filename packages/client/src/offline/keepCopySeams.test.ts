// @vitest-environment jsdom
/** Spec §25 З942: the copy also has the unfinished match's field and the small pictures of all fields. */
import { expect, it } from 'vitest';
import { keepCopy, type KeepHost } from './keepCopy.ts';

const PAGE =
  '<html><head><script type="module" src="/assets/one.js"></script></head><body></body></html>';

it.each([
  ['all of it is there', [] as string[], ['/s/reef/hub.webp', '/s/steam/a.webp', '/s/ua/a.webp']],
  [
    'what is missing does not spoil the copy',
    ['/s/steam/manifest.json', '/s/reef/hub.webp'],
    ['/s/ua/a.webp'],
  ],
  ['half a pack does not count as kept', ['/s/steam/a.webp'], ['/s/reef/hub.webp', '/s/ua/a.webp']],
])('%s', async (_, missing, pictures) => {
  const files = new Map<string, Response>();
  const cache = {
    match: (url: string) => Promise.resolve(files.get(url)?.clone()),
    put: (url: string, res: Response) => Promise.resolve(void files.set(url, res)),
  } as unknown as Cache;
  const host: KeepHost = {
    doc: new DOMParser().parseFromString(PAGE, 'text/html'),
    loaded: () => [],
    pack: '/s/ua/',
    savedPack: '/s/steam/',
    thumbs: ['/s/reef/hub.webp'],
    fetch: (url) =>
      Promise.resolve(
        missing.includes(url)
          ? new Response('', { status: 404 })
          : new Response(
              url === '/'
                ? PAGE
                : url.endsWith('.json')
                  ? '{"output":{"files":{"a.webp":{}}}}'
                  : url,
            ),
      ),
    caches: {
      open: () => Promise.resolve(cache),
      keys: () => Promise.resolve([]),
      delete: () => Promise.resolve(true),
    },
  };
  expect(await keepCopy(host)).toBe(true);
  expect(files.has('/')).toBe(true);
  expect(files.has('/s/steam/manifest.json')).toBe(pictures.includes('/s/steam/a.webp'));
  expect([...files.keys()].filter((f) => f.endsWith('.webp')).sort()).toEqual(pictures);
});
