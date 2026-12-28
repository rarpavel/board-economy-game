/** З600: the first match's files are fetched from the hub, code first, and never in the way of the hub itself. */
import { describe, expect, it, vi } from 'vitest';
import { firstPackFiles, warmUp, type WarmHost } from './warmUp.ts';

const LIST = JSON.stringify({
  room: ['/a/sdk.js'],
  match: ['/a/m.js', '/a/m.css'],
  pictures: ['/a/fair.webp'],
});
const MANIFEST = {
  firstFrame: ['tile', 'other', 'gone'],
  roles: { builder: { portrait: 'face' } },
  output: {
    assets: {
      tile: { file: 'atlas.webp', sheet: 'atlas.json' },
      other: { file: 'atlas.webp', sheet: 'atlas.json' },
      face: { file: 'face.webp' },
      card: { file: 'card.webp' },
    },
  },
};

function host(over: Partial<WarmHost> = {}) {
  const asked: string[] = [];
  const onMatch = vi.fn();
  const h: WarmHost = {
    list: LIST,
    saveData: false,
    pictures: ['/a/sheet.webp'],
    pack: '/skins/ua/',
    fetch: async (url) => {
      asked.push(url);
      return new Response(url.endsWith('manifest.json') ? JSON.stringify(MANIFEST) : 'x');
    },
    settled: async () => undefined,
    onMatch,
    ...over,
  };
  return { h, asked, onMatch };
}

describe('warmUp', () => {
  it('asks for the SDK, then the match code, the pictures and the first frame of the pack', async () => {
    const { h, asked, onMatch } = host();
    await warmUp(h);
    expect(asked).toEqual([
      '/a/sdk.js',
      '/a/m.js',
      '/a/m.css',
      '/a/fair.webp',
      '/a/sheet.webp',
      '/skins/ua/manifest.json',
      '/skins/ua/atlas.webp',
      '/skins/ua/atlas.json',
      '/skins/ua/face.webp',
    ]);
    expect(onMatch).toHaveBeenCalledOnce();
  });

  it('waits for the hub’s own fonts and pictures', async () => {
    let settle: () => void = () => undefined;
    const { h, asked } = host({ settled: () => new Promise<void>((r) => (settle = r)) });
    const done = warmUp(h);
    await Promise.resolve();
    expect(asked).toEqual([]);
    settle();
    await done;
    expect(asked).not.toEqual([]);
  });

  it('asks for nothing with Data Saver on or without a list (the dev server)', async () => {
    for (const over of [{ saveData: true }, { list: null }]) {
      const { h, asked } = host(over);
      await warmUp(h);
      expect(asked).toEqual([]);
    }
  });

  it('goes on after a failed file, but does not call the match code ready', async () => {
    const { h, asked, onMatch } = host();
    await warmUp({
      ...h,
      fetch: async (url) => {
        const res = await h.fetch(url);
        if (url === '/a/sdk.js') throw new TypeError('dropped');
        return url === '/a/m.js' ? new Response('', { status: 503 }) : res;
      },
    });
    expect(asked).toHaveLength(9);
    expect(onMatch).not.toHaveBeenCalled();
  });

  it('takes a manifest of another shape as one without files', () => {
    for (const m of [null, 1, {}, { firstFrame: 'x' }, { firstFrame: ['a'], output: {} }])
      expect(firstPackFiles(m)).toEqual([]);
  });
});
