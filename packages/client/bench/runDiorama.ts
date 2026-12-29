/**
 * The diorama bench itself (#79 decision 5): a scripted sequence with no server, 5 tokens hopping, the slice group
 * growing 0→3 and back, and the board's own effects (island plan I-M1): two payments of 10 coins every 700 ms and a
 * tile flash with dust, about 30 pooled particles live, on the real BoardView and a skin pack. Two pages run it:
 * `bench/diorama.html` (the guard on the dev server) and `phone-check/` (a real phone on the live site, #8).
 */
import { Ticker, type WebGLRenderer } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { BoardView } from '../src/board/boardView.ts';
import type { Config, State } from '../src/board/model.ts';
import { createBoardApp, isLowPowerDevice } from '../src/board/pixiApp.ts';
import { colorNumber } from '../src/design/tokens.ts';
import { advanceMotion } from '../src/motion/clock.ts';
import type { LoadedSkin } from '../src/skin/loadSkin.ts';

export interface BenchResult {
  readonly seconds: number;
  readonly frames: number;
  readonly fps: number;
  readonly p95: number;
  readonly max: number;
  readonly over50: number;
  /** Those of `over50` in the first START_MS: the textures go to the GPU then, before the board is in full swing. */
  readonly over50AtStart: number;
  /** The skin pack was there and verified; false = the grey board, cheaper to draw. */
  readonly skin: boolean;
  readonly lowPower: boolean;
  readonly resolution: number;
  /** Mean GL draw calls over the frames that drew. */
  readonly drawsPerFrame: number;
  /** Texture memory in MB (RGBA, plus a third for mipmaps) at the end of the run. */
  readonly textureMB: number;
  /** Steps of PixiJS's Ticker.system (texture GC scheduler) during the run: it runs on the board's frames only. */
  readonly systemTicks: number;
}

const START_MS = 2_000;

/** The match's board on a phone held upright, canvas px. */
export const PHONE_CANVAS = { width: 600, height: 1300 };

/**
 * Re-audit r2 island 4 M4: the scene a player gets, not only the 600 × 390 slice. `?scene=phone`: a phone held
 * upright, the canvas 600 × 1300 at resolution 1.3 (1.32 MP, as the match frame); `?scene=wide`: 600 × 390 at 3.07
 * (2.2 MP, the pixel budget on a tablet or a desktop at DPR 2). Both with the island's life on, as in a match.
 */
const SCENES: Record<string, { width: number; height: number; resolution: number }> = {
  phone: { ...PHONE_CANVAS, resolution: 1.3 },
  wide: { width: 600, height: 390, resolution: 3.07 },
};

function percentile(xs: readonly number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] ?? 0;
}

export interface BenchOptions {
  /** Where the canvas goes. */
  readonly board: HTMLElement;
  readonly seconds: number;
  /** A frame longer than this, ms, counts in `over50`; the guard stretches it on a machine slower than the dev container. */
  readonly longMs: number;
  /** One of SCENES, or null for the 600 × 390 slice. */
  readonly scene: string | null;
  /** Backing px per canvas px instead of the scene's own: the phone check draws what the game would on that phone. */
  readonly resolution?: number;
  readonly loadSkin: () => Promise<LoadedSkin | null>;
  /** The board is up with its pack and the first frame is about to be drawn. */
  readonly onFirstFrame?: () => void;
}

export async function runDiorama(opts: BenchOptions): Promise<BenchResult> {
  const { seconds, longMs, scene } = opts;
  const sized = scene === null ? undefined : SCENES[scene];
  const config = createRulesetConfig(40, 4) as unknown as Config;
  const lowPower = isLowPowerDevice(navigator as Navigator & { deviceMemory?: number });
  const app = await createBoardApp({
    width: 600,
    height: 390,
    background: colorNumber('surface-2'),
  });
  opts.board.append(app.canvas);
  const view = new BoardView(app, config);

  let draws = 0;
  const gl = (app.renderer as WebGLRenderer).gl;
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ] as const) {
    const original = gl[name].bind(gl) as (...args: unknown[]) => void;
    (gl as unknown as Record<string, unknown>)[name] = (...args: unknown[]): void => {
      draws += 1;
      original(...args);
    };
  }
  let systemTicks = 0;
  Ticker.system.add(() => {
    systemTicks += 1;
  });

  function textureMB(): number {
    let bytes = 0;
    for (const t of (app.renderer as WebGLRenderer).texture.managedTextures) {
      // A texture destroyed after a resize (the island cached again) leaves an empty slot in Pixi's list.
      if ((t as typeof t | null) === null) continue;
      bytes += t.pixelWidth * t.pixelHeight * 4 * (t.mipLevelCount > 1 ? 4 / 3 : 1);
    }
    return Math.round((bytes / 2 ** 20) * 10) / 10;
  }

  const levels: (0 | 1 | 2 | 3)[] = config.board.map(() => 0);
  const state = (): State =>
    ({
      cells: levels.map((level) => ({ owner: 0, level, mortgage: null })),
      seats: [],
    }) as unknown as State;
  view.render(state());

  const skin = await opts.loadSkin();
  if (skin !== null) {
    await skin.rest;
    view.attachSkin(skin.manifest, skin.texture);
  }

  const slice = config.board.flatMap((c, i) =>
    c.kind === 'property' && c.group === 'A' ? [i] : [],
  );
  const positions = new Map<number, number>([1, 2, 3, 4, 5].map((p) => [p, p * 6]));
  view.placeTokens(positions);
  // The match's size, laid out after the skin as BoardCanvas does once the board is up.
  if (sized !== undefined)
    view.resize(sized.width, sized.height, opts.resolution ?? sized.resolution);

  view.setMotion('normal', lowPower);
  if (sized !== undefined) view.setLife(true);
  let payAt = 0;
  let pays = 0;

  const frameTimes: number[] = [];
  const frameDraws: number[] = [];
  let last = 0;
  let drawsAt = 0;
  let hopAt = 0;
  let growAt = 0;
  let step = 0;
  let elapsed = 0;

  app.ticker.add((t) => {
    const dt = t.deltaMS;
    elapsed += dt;
    advanceMotion(dt);
    view.frame(dt);
    // Tokens: every 900 ms each token hops 1–6 cells along a fixed sequence (no randomness in a bench).
    hopAt += dt;
    if (hopAt >= 900) {
      hopAt = 0;
      for (const [player, from] of positions) {
        const to = (from + 1 + ((step + player) % 6)) % config.board.length;
        positions.set(player, to);
        view.hop(player, from, to, 800);
      }
      step += 1;
    }
    // The slice group grows 0→3, then sells back down.
    growAt += dt;
    if (growAt >= 1500) {
      growAt = 0;
      const up = Math.floor(step / 8) % 2 === 0;
      for (const cell of slice) {
        const from = levels[cell] ?? 0;
        const to = (up ? Math.min(3, from + 1) : Math.max(0, from - 1)) as 0 | 1 | 2 | 3;
        levels[cell] = to;
        view.changeLevel(cell, from, to, 600);
      }
      view.render(state());
    }
    // Coins between tokens and with the bank, a purchase flash: the board's effects on its particle pool.
    payAt += dt;
    if (payAt >= 700) {
      payAt = 0;
      pays += 1;
      const from = 1 + (pays % 5);
      view.payMoney(from, 1 + ((pays + 2) % 5), 250, 700);
      view.payMoney(pays % 2 === 0 ? null : from, pays % 2 === 0 ? from : null, 150, 700);
      view.propertyTaken(slice[pays % slice.length] ?? 1, from);
    }
  });

  const done = new Promise<BenchResult>((resolve) => {
    const raf = (now: number): void => {
      if (last === 0) opts.onFirstFrame?.();
      else {
        frameTimes.push(now - last);
        frameDraws.push(draws - drawsAt);
      }
      last = now;
      drawsAt = draws;
      if (elapsed < seconds * 1000) {
        requestAnimationFrame(raf);
        return;
      }
      app.ticker.stop();
      view.setLife(false);
      const total = frameTimes.reduce((a, b) => a + b, 0);
      let at = 0;
      const over50AtStart = frameTimes.filter((f) => {
        at += f;
        return f > longMs && at - f < START_MS;
      }).length;
      const drawn = frameDraws.filter((d) => d > 0);
      resolve({
        seconds,
        frames: frameTimes.length,
        fps: Math.round((frameTimes.length / total) * 1000 * 10) / 10,
        p95: Math.round(percentile(frameTimes, 0.95) * 10) / 10,
        max: Math.round(Math.max(...frameTimes) * 10) / 10,
        over50: frameTimes.filter((f) => f > longMs).length,
        over50AtStart,
        skin: skin !== null,
        lowPower,
        resolution: app.renderer.resolution,
        drawsPerFrame:
          drawn.length === 0
            ? 0
            : Math.round((drawn.reduce((a, b) => a + b, 0) / drawn.length) * 10) / 10,
        textureMB: textureMB(),
        systemTicks,
      });
    };
    requestAnimationFrame(raf);
  });
  app.ticker.start();
  return done;
}
