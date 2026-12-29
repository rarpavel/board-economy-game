/**
 * Loads a built skin pack (#77) for the diorama (#79 decision 4): fetch the manifest, verify its signature, refuse a
 * draft pack where drafts are not allowed, then fetch the first-frame files, check each against its SHA-256 from the
 * signed manifest, and turn them into textures. The other files follow in `rest`.
 */
import { Assets, Spritesheet, type SpritesheetData, type Texture } from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { verifiedManifest } from './verify.ts';

export { DEV_SKIN_URL } from './defaultPack.ts';

export interface LoadedSkin {
  readonly manifest: SkinManifest;
  /** Texture of an asset id once its file is loaded. */
  texture(id: string): Texture | undefined;
  /**
   * Object URL of an image asset for the DOM (card art, a role portrait, or a building cut from its atlas), verified
   * like the rest; null when the pack has no such asset or it does not verify. Revoked by `unload`.
   */
  imageUrl(id: string): Promise<string | null>;
  /** Resolves when every building asset is loaded (the first frame is loaded already). */
  readonly rest: Promise<void>;
  /** Frees the pack's textures and drops them from the PixiJS Assets cache. */
  unload(): void;
}

export interface LoadSkinOptions {
  /** URL of the pack directory, ending in `/`. */
  readonly baseUrl: string;
  /** Ed25519 public key, base64 of the raw 32 bytes. */
  readonly publicKey: string;
  /** #77 decision 3: production builds refuse draft packs. */
  readonly allowDraft: boolean;
  /**
   * Postponed Low C19 (scenario audit r6 g1 L-4, spec §25 З482): the verified manifest and `imageUrl` as soon as the
   * manifest verifies, before the board's first frame loads, so DOM art (the role portraits) does not wait for the
   * board atlases. The `imageUrl` is the loaded pack's own; it returns null once the load fails or the pack unloads.
   */
  readonly onManifest?: (early: {
    readonly manifest: SkinManifest;
    readonly imageUrl: (id: string) => Promise<string | null>;
  }) => void;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The WebKit engine: Safari, and every browser on iOS (CriOS, FxiOS…); not Chromium or Firefox, whose user agents also
 * name AppleWebKit or none.
 */
export function isWebKitEngine(ua: string): boolean {
  return /AppleWebKit\//.test(ua) && !/(Chrome|Chromium|Edg|OPR)\//.test(ua);
}

let decodePreferenceSet = false;

/**
 * Compat audit r1 H4: in WebKit an ImageBitmap that Pixi decodes in its worker sometimes reaches WebGL empty (0–6.5 %
 * of the building atlas's opaque pixels instead of 13.1 %), so the board shows flat tiles without buildings; decoded in
 * the page it is always whole. Seen in WebKitGTK, not yet confirmed on a real Safari, so only WebKit decodes in the
 * page (still `createImageBitmap`, asynchronous); other engines keep Pixi's worker.
 */
export function preferPageDecodeOnWebKit(): void {
  if (decodePreferenceSet) return;
  decodePreferenceSet = true;
  if (typeof navigator !== 'undefined' && isWebKitEngine(navigator.userAgent)) {
    Assets.setPreferences({ preferWorkers: false });
  }
}

/** Waits before the second and third try of a skin request (compat audit r2 N2). */
export const SKIN_FETCH_WAITS_MS: readonly number[] = [1000, 3000];

/**
 * Compat audit r2 N2: one failed request for the manifest or a pack file left the whole match without names, prices,
 * portraits or buildings until a reload. A dropped connection or a server-side answer (5xx, 408, 429) is tried again
 * after a short wait; any other answer (404, 403…) is returned at once, as is the last try's.
 */
export async function fetchRetrying(
  url: string,
  waitsMs: readonly number[] = SKIN_FETCH_WAITS_MS,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<Response> {
  for (const wait of waitsMs) {
    try {
      const res = await fetch(url);
      if (res.ok || !(res.status >= 500 || res.status === 408 || res.status === 429)) return res;
    } catch {
      // Dropped: try again below.
    }
    await sleep(wait);
  }
  return fetch(url);
}

/** The pack's verified manifest alone; null as `loadSkin`. */
export async function loadManifest(
  opts: Pick<LoadSkinOptions, 'baseUrl' | 'publicKey' | 'allowDraft'>,
): Promise<SkinManifest | null> {
  const res = await fetchRetrying(`${opts.baseUrl}manifest.json`);
  if (!res.ok) return null;
  const manifest = await verifiedManifest(await res.text(), opts.publicKey);
  return manifest === null || (manifest.draft && !opts.allowDraft) ? null : manifest;
}

/** null when the pack is missing, does not verify, or is a draft where drafts are not allowed. */
export async function loadSkin(opts: LoadSkinOptions): Promise<LoadedSkin | null> {
  preferPageDecodeOnWebKit();
  const manifest = await loadManifest(opts);
  const output = manifest?.output;
  if (manifest === null || output === undefined) return null;

  /** Verified bytes of an output file. */
  const fetchFile = async (path: string): Promise<ArrayBuffer> => {
    const expected = output.files[path];
    if (expected === undefined) throw new Error(`skin file not in manifest: ${path}`);
    const r = await fetchRetrying(`${opts.baseUrl}${path}`);
    if (!r.ok) throw new Error(`skin file ${path}: HTTP ${r.status}`);
    const bytes = await r.arrayBuffer();
    if ((await sha256Hex(bytes)) !== expected.sha256)
      throw new Error(`skin file ${path} does not match its hash`);
    return bytes;
  };
  const cacheKeys: string[] = [];
  const imageTexture = async (path: string): Promise<Texture> => {
    const svg = path.endsWith('.svg');
    const blob = new Blob([await fetchFile(path)], { type: svg ? 'image/svg+xml' : 'image/webp' });
    const url = URL.createObjectURL(blob);
    cacheKeys.push(url);
    try {
      // Re-audit r2 island 4 M5: raster atlases get mipmaps, so buildings drawn at a fraction of their size (overview,
      // phone) are filtered instead of shimmering; costs about a third more texture memory for those atlases. Nearest
      // mip level, not a blend of two: trilinear doubled the long frames at DPR 2 in the software-GL bench. A match's
      // board at full power switches its buildings to the blend (BoardView.applyMipmapFilter, re-audit r3 i4 M3).
      return await Assets.load<Texture>(
        svg
          ? { src: url, parser: 'svg' }
          : {
              src: url,
              parser: 'texture',
              data: { autoGenerateMipmaps: true, mipmapFilter: 'nearest' },
            },
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const textures = new Map<string, Texture>();
  const loading = new Map<string, Promise<void>>();
  /** Loads the file behind an asset id once; an atlas sheet fills every frame it holds. */
  const load = (id: string): Promise<void> => {
    const place = output.assets[id];
    if (place === undefined) return Promise.resolve();
    const key = place.sheet ?? place.file;
    let p = loading.get(key);
    if (p === undefined) {
      p = (async () => {
        if (place.sheet === undefined) {
          textures.set(id, await imageTexture(place.file));
          return;
        }
        const data = JSON.parse(
          new TextDecoder().decode(await fetchFile(place.sheet)),
        ) as SpritesheetData;
        const sheet = new Spritesheet({ texture: await imageTexture(place.file), data });
        await sheet.parse();
        for (const [frame, tex] of Object.entries(sheet.textures)) textures.set(frame, tex);
      })();
      loading.set(key, p);
    }
    return p;
  };

  /**
   * One frame of an atlas sheet as its own image (S3: the building preview on the buy and auction cards). The pack's
   * atlases are neither rotated nor trimmed (packages/skins builder/atlas.ts), so a frame is a plain rectangle. The
   * sheet is kept packed (some 200 KB) and only the frame is cut from it: decoded whole it held 14–20 MB all match (З710).
   */
  const sheets = new Map<string, Promise<{ packed: Blob; data: SpritesheetData }>>();
  const sheetFrame = async (file: string, sheet: string, id: string): Promise<Blob | null> => {
    let s = sheets.get(sheet);
    if (s === undefined) {
      s = Promise.all([fetchFile(file), fetchFile(sheet)]).then(([img, json]) => ({
        packed: new Blob([img], { type: 'image/webp' }),
        data: JSON.parse(new TextDecoder().decode(json)) as SpritesheetData,
      }));
      sheets.set(sheet, s);
    }
    const { packed, data } = await s;
    const rect = data.frames[id]?.frame;
    if (rect === undefined) return null;
    const image = await createImageBitmap(packed, rect.x, rect.y, rect.w, rect.h);
    const canvas = document.createElement('canvas');
    canvas.width = rect.w;
    canvas.height = rect.h;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      image.close();
      return null;
    }
    ctx.drawImage(image, 0, 0);
    image.close();
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp'));
  };
  const imageUrls = new Map<string, Promise<string | null>>();
  const objectUrls: string[] = [];
  let disposed = false;
  const imageUrl = (id: string): Promise<string | null> => {
    if (disposed) return Promise.resolve(null);
    let p = imageUrls.get(id);
    if (p === undefined) {
      const place = output.assets[id];
      const keep = (blob: Blob | null): string | null => {
        if (disposed || blob === null) return null;
        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        return url;
      };
      p =
        place === undefined
          ? Promise.resolve(null)
          : place.sheet === undefined
            ? fetchFile(place.file).then(
                (bytes) => {
                  const type = place.file.endsWith('.svg') ? 'image/svg+xml' : 'image/webp';
                  return keep(new Blob([bytes], { type }));
                },
                () => null,
              )
            : sheetFrame(place.file, place.sheet, id).then(keep, () => null);
      imageUrls.set(id, p);
    }
    return p;
  };

  opts.onManifest?.({ manifest, imageUrl });
  try {
    await Promise.all(manifest.firstFrame.map(load));
  } catch (e) {
    // The pack never reaches the board: the early art goes with it (a retry loads it again).
    disposed = true;
    imageUrls.clear();
    for (const url of objectUrls.splice(0)) URL.revokeObjectURL(url);
    throw e;
  }
  const others = Object.values(manifest.cells).flatMap((c) => [
    c.asset,
    ...(c.upgradeAssets ?? []),
  ]);
  const rest = Promise.all(others.map(load)).then(() => undefined);
  return {
    manifest,
    texture: (id) => textures.get(id),
    imageUrl,
    rest,
    unload: () => {
      textures.clear();
      disposed = true;
      sheets.clear();
      imageUrls.clear();
      for (const url of objectUrls.splice(0)) URL.revokeObjectURL(url);
      void Assets.unload(cacheKeys.splice(0));
    },
  };
}
