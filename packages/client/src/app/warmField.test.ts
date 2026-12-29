// @vitest-environment jsdom
/** З630: a field picked after the first warm-up, or a friend's, is fetched too, once, and only where files are warmed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const LIST = '{"room":[],"match":[],"pictures":[]}';
let asked: string[] = [];

beforeEach(() => {
  asked = [];
  vi.resetModules();
  vi.stubGlobal('__SKIN_DEV_KEY__', 'key');
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return Promise.resolve(
      new Response('{"firstFrame":["a"],"output":{"assets":{"a":{"file":"a.webp"}}}}'),
    );
  });
  Object.defineProperty(document, 'fonts', {
    value: { ready: Promise.resolve() },
    configurable: true,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const packs = (): string[] => asked.filter((u) => u.startsWith('/skins/'));

it('fetches a new field once and the player’s own not again', async () => {
  document.body.innerHTML = `<script type="application/json" id="warm-files">${LIST}</script>`;
  const { startWarmUp, warmField } = await import('./warmUp.ts');
  startWarmUp();
  await warmField('skin.fantasy');
  await warmField('skin.fantasy');
  await warmField('skin.ua');
  expect(packs()).toEqual([
    '/skins/ua/1.3.0/manifest.json',
    '/skins/ua/1.3.0/a.webp',
    '/skins/fantasy/1.1.0/manifest.json',
    '/skins/fantasy/1.1.0/a.webp',
  ]);
});

it('fetches nothing where the first warm-up does not run (no list: the dev server)', async () => {
  const { startWarmUp, warmField } = await import('./warmUp.ts');
  startWarmUp();
  await warmField('skin.fantasy');
  expect(asked).toEqual([]);
});
