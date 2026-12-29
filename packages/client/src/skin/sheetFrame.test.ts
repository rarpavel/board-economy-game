// @vitest-environment jsdom
/** Spec §25 З710: a building's picture is cut from the packed atlas; the decoded atlas is not kept. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SkinManifest } from '@rollisle/skins';

const bytes = new Uint8Array([1, 2, 3]);
const frames = {
  b1: { frame: { x: 10, y: 20, w: 30, h: 40 } },
  b2: { frame: { x: 50, y: 20, w: 31, h: 41 } },
};
const files: Record<string, Uint8Array<ArrayBuffer>> = {
  'atlas.webp': bytes,
  'atlas.json': new TextEncoder().encode(JSON.stringify({ frames })),
};
const hex = async (b: Uint8Array<ArrayBuffer>): Promise<string> =>
  Buffer.from(await crypto.subtle.digest('SHA-256', b)).toString('hex');

let manifest: SkinManifest;
vi.mock('./verify.ts', () => ({ verifiedManifest: () => Promise.resolve(manifest) }));

afterEach(() => vi.unstubAllGlobals());

describe('imageUrl of an atlas frame', () => {
  it('decodes only the frame, frees it at once, and fetches the atlas once', async () => {
    const place = { file: 'atlas.webp', sheet: 'atlas.json' };
    manifest = {
      draft: false,
      firstFrame: [],
      cells: {},
      output: {
        assets: { b1: place, b2: place },
        files: Object.fromEntries(
          await Promise.all(
            Object.entries(files).map(async ([k, b]) => [k, { sha256: await hex(b) }] as const),
          ),
        ),
      },
    } as unknown as SkinManifest;
    const fetched: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      const name = url.split('/').pop() ?? '';
      fetched.push(name);
      return Promise.resolve(new Response(files[name] ?? '{}'));
    });
    const closed = vi.fn();
    const decode = vi.fn<(b: Blob, ...rect: number[]) => Promise<{ close: () => void }>>(() =>
      Promise.resolve({ close: closed }),
    );
    vi.stubGlobal('createImageBitmap', decode);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['x'])));
    let n = 0;
    URL.createObjectURL = () => `blob:${n++}`;

    const { loadSkin } = await import('./loadSkin.ts');
    const skin = await loadSkin({ baseUrl: '/p/', publicKey: '', allowDraft: false });
    expect(await skin?.imageUrl('b1')).toBe('blob:0');
    expect(await skin?.imageUrl('b2')).toBe('blob:1');
    expect(decode.mock.calls.map(([, ...rect]) => rect)).toEqual([
      [10, 20, 30, 40],
      [50, 20, 31, 41],
    ]);
    expect(closed).toHaveBeenCalledTimes(2);
    expect(fetched.filter((f) => f === 'atlas.webp')).toHaveLength(1);
  });
});
