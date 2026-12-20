/**
 * Diorama bench (#79 decision 5): a scripted sequence with no server, 5 tokens hopping, the slice group growing
 * 0→3 and back, 30 particles, on the real BoardView and the dev skin pack. Prints fps, p95 and max frame time and the
 * number of frames over 50 ms, with draw calls per drawn frame and texture memory (stable on any GPU, unlike the frame
 * times). `?seconds=N` (default 60). Open `/bench/diorama.html` on the device under test
 * (`pnpm --filter @rollisle/client dev`); `pnpm --filter @rollisle/client bench` runs it headless as a guard.
 */
import { Graphics, Ticker, type WebGLRenderer } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { BoardView } from '../src/board/boardView.ts';
import type { Config, State } from '../src/board/model.ts';
import { ParticlePool } from '../src/board/particles.ts';
import { createBoardApp, isLowPowerDevice } from '../src/board/pixiApp.ts';
import { colorNumber } from '../src/design/tokens.ts';
import { advanceMotion } from '../src/motion/clock.ts';
import { DEV_SKIN_URL, loadSkin } from '../src/skin/loadSkin.ts';

export interface BenchResult {
  readonly seconds: number;
  readonly frames: number;
  readonly fps: number;
  readonly p95: number;
  readonly max: number;
  readonly over50: number;
  readonly lowPower: boolean;
  readonly resolution: number;
  /** Mean GL draw calls over the frames that drew. */
  readonly drawsPerFrame: number;
  /** Texture memory in MB (RGBA, plus a third for mipmaps) at the end of the run. */
  readonly textureMB: number;
  /** Steps of PixiJS's Ticker.system (texture GC scheduler) during the run: it runs on the board's frames only. */
  readonly systemTicks: number;
}

const seconds = Number(new URLSearchParams(location.search).get('seconds') ?? '60');
const out = document.getElementById('result') as HTMLPreElement;
const config = createRulesetConfig(40, 4) as unknown as Config;
const lowPower = isLowPowerDevice(navigator as Navigator & { deviceMemory?: number });
const app = await createBoardApp({ width: 600, height: 390, background: colorNumber('surface-2') });
document.getElementById('board')?.append(app.canvas);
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

const key = __SKIN_DEV_KEY__;
if (key !== null) {
  const skin = await loadSkin({ baseUrl: DEV_SKIN_URL, publicKey: key, allowDraft: true });
  if (skin !== null) {
    await skin.rest;
    view.attachSkin(skin.manifest, skin.texture);
  }
}

const slice = config.board.flatMap((c, i) => (c.kind === 'property' && c.group === 'A' ? [i] : []));
const positions = new Map<number, number>([1, 2, 3, 4, 5].map((p) => [p, p * 6]));
view.placeTokens(positions);

type Dot = Graphics & { vy: number; life: number };
const pool = new ParticlePool<Dot>(
  () => {
    const g = new Graphics().circle(0, 0, 3).fill({ color: colorNumber('honey') }) as Dot;
    app.stage.addChild(g);
    return g;
  },
  (g) => {
    g.visible = false;
  },
  lowPower,
);
const dots: Dot[] = [];
let spawn = 0;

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
  // 30 particles rising and fading, reused from the pool.
  for (spawn += dt; spawn >= 33 && dots.length < 30; spawn -= 33) {
    const d = pool.acquire();
    if (d === null) break;
    d.visible = true;
    d.alpha = 1;
    d.position.set(100 + ((step * 37 + dots.length * 53) % 400), 360);
    d.vy = -0.08 - (dots.length % 5) * 0.01;
    d.life = 1000;
    dots.push(d);
  }
  for (let i = dots.length - 1; i >= 0; i--) {
    const d = dots[i] as Dot;
    d.life -= dt;
    d.y += d.vy * dt;
    d.alpha = Math.max(0, d.life / 1000);
    if (d.life <= 0) {
      pool.release(d);
      dots.splice(i, 1);
    }
  }
});

function percentile(xs: readonly number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] ?? 0;
}

const done = new Promise<BenchResult>((resolve) => {
  const raf = (now: number): void => {
    if (last !== 0) {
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
    const total = frameTimes.reduce((a, b) => a + b, 0);
    const drawn = frameDraws.filter((d) => d > 0);
    resolve({
      seconds,
      frames: frameTimes.length,
      fps: Math.round((frameTimes.length / total) * 1000 * 10) / 10,
      p95: Math.round(percentile(frameTimes, 0.95) * 10) / 10,
      max: Math.round(Math.max(...frameTimes) * 10) / 10,
      over50: frameTimes.filter((f) => f > 50).length,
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
const result = await done;
out.textContent = JSON.stringify(result, null, 2);
out.dataset['done'] = 'true';
