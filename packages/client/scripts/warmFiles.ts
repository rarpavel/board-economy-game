/**
 * З600: the files a first match needs beyond the hub's own, listed in the built page as JSON (`#warm-files`) for
 * `src/app/warmUp.ts`, which fetches them while the player is still on the hub. Only the build knows the hashed names.
 */
import type { Plugin } from 'vite';

/** The part of a Rollup chunk this reads. */
export interface ChunkLike {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry?: boolean;
  readonly facadeModuleId?: string | null;
  readonly moduleIds?: readonly string[];
  readonly imports?: readonly string[];
  readonly dynamicImports?: readonly string[];
  readonly viteMetadata?:
    | { readonly importedCss: ReadonlySet<string>; readonly importedAssets: ReadonlySet<string> }
    | undefined;
}

export type BundleLike = Readonly<Record<string, ChunkLike>>;

export interface WarmFiles {
  /** The room SDK: needed first, also by an invite link. */
  readonly room: readonly string[];
  /** The match screen's code and styles, with its board. */
  readonly match: readonly string[];
  /** Pictures only the match screen uses. */
  readonly pictures: readonly string[];
}

const ROOM_ENTRY = /\/@colyseus\/sdk\//;
const MATCH_ENTRY = /\/src\/screens\/MatchScreen\.tsx$/;
const OFFLINE_ENTRY =
  /\/src\/(device\/(deviceLink\.ts|TogetherForm\.tsx)|challenges\/ChallengeList\.tsx)$/;
const ENGLISH_ENTRY = /\/src\/i18n\/en\.ts$/;
/** What Pixi loads by itself for the renderer the board asks for (WebGL); its other renderers stay on the server. */
const PIXI_LAZY = /\/pixi\.js\/.*\/(browserAll|WebGLRenderer)\.m?js$/;

/** Files behind the lazy chunks of the first match that the page's own scripts do not load already. */
export function warmFiles(bundle: BundleLike): WarmFiles {
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
  const seen = new Set<string>();
  const pictures: string[] = [];
  const collect = (file: string, out: string[]): void => {
    const chunk = bundle[file];
    if (chunk === undefined || chunk.type !== 'chunk' || seen.has(file)) return;
    seen.add(file);
    out.push(file);
    for (const css of chunk.viteMetadata?.importedCss ?? []) {
      if (!seen.has(css)) out.push(css);
      seen.add(css);
    }
    for (const asset of chunk.viteMetadata?.importedAssets ?? []) {
      // Not fonts: they load by the letters on screen (unicode-range).
      if (!seen.has(asset) && /\.(webp|png|svg)$/.test(asset)) pictures.push(asset);
      seen.add(asset);
    }
    for (const next of chunk.imports ?? []) collect(next, out);
  };
  const lazy = (entry: RegExp): ChunkLike | undefined =>
    chunks.find((c) => c.isEntry !== true && entry.test(c.facadeModuleId ?? ''));

  for (const c of chunks) if (c.isEntry === true) collect(c.fileName, []);
  // The hub's own pictures are the hub's to load.
  pictures.length = 0;
  const roomEntry = lazy(ROOM_ENTRY);
  const matchEntry = lazy(MATCH_ENTRY);
  if (roomEntry === undefined || matchEntry === undefined)
    throw new Error('warm files: the room SDK and the match screen must be lazy chunks');
  const room: string[] = [];
  const match: string[] = [];
  collect(roomEntry.fileName, room);
  collect(matchEntry.fileName, match);
  for (const c of chunks) if (PIXI_LAZY.test(c.facadeModuleId ?? '')) collect(c.fileName, match);
  return { room, match, pictures };
}

/**
 * Spec §25 З980: what a match without a network needs besides (the match on the device, the list of challenges). Not
 * fetched ahead, only kept in the device's copy of the game (src/offline/keepCopy.ts).
 */
export function offlineFiles(bundle: BundleLike): string[] {
  const out = new Set<string>();
  const collect = (file: string): void => {
    const chunk = bundle[file];
    if (chunk === undefined || chunk.type !== 'chunk' || out.has(file)) return;
    out.add(file);
    for (const css of chunk.viteMetadata?.importedCss ?? []) out.add(css);
    for (const next of chunk.imports ?? []) collect(next);
  };
  for (const c of Object.values(bundle))
    if (c.isEntry !== true && OFFLINE_ENTRY.test(c.facadeModuleId ?? '')) collect(c.fileName);
  return [...out];
}

/** З781: the file of the English texts, which index.html asks for early when the player reads English. */
export function englishFile(bundle: BundleLike): string {
  const chunk = Object.values(bundle).find(
    (c) => c.type === 'chunk' && c.isEntry !== true && ENGLISH_ENTRY.test(c.facadeModuleId ?? ''),
  );
  if (chunk === undefined) throw new Error('warm files: the English texts must be a lazy chunk');
  return chunk.fileName;
}

/** Puts the list into the built index.html; the dev server has none, and warmUp.ts then does nothing. */
export function warmFilesList(): Plugin {
  let base = '/';
  return {
    name: 'rollisle-warm-files',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        // Other pages of the project (the UI kit, the benches) have no match screen.
        if (ctx.bundle === undefined || !ctx.filename.endsWith('/client/index.html')) return html;
        const { room, match, pictures } = warmFiles(ctx.bundle as BundleLike);
        const urls = (files: readonly string[]): string[] => files.map((f) => `${base}${f}`);
        return [
          {
            tag: 'meta',
            attrs: { name: 'en-texts', content: `${base}${englishFile(ctx.bundle as BundleLike)}` },
            injectTo: 'head',
          },
          {
            tag: 'script',
            attrs: { type: 'application/json', id: 'warm-files' },
            children: JSON.stringify({
              room: urls(room),
              match: urls(match),
              pictures: urls(pictures),
              offline: urls(offlineFiles(ctx.bundle as BundleLike)),
            }),
            injectTo: 'body',
          },
        ];
      },
    },
  };
}
