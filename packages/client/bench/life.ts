/**
 * Island life bench (island plan I-M5, ADR 0004 amendment of 20.12.2026): a still late-game board, owners' flags on
 * every property, the first group at level 3 (smoke), five tokens and an active one, with the life layer on and the
 * board's own ticker stopped, as between turns. Prints how many frames the slow life clock draws per second, the CPU
 * time of one such frame (p95, render included), GL draw calls per frame and requestAnimationFrame calls per second.
 * `?seconds=N` (default 20), `?economy=1` for «Економія», `?motion=reduced` for «Менше руху», `?skin=skin.fantasy` for a
 * room's skin with its own life (spec §25 З610). Open `/bench/life.html` on the device under test
 * (`pnpm --filter @rollisle/client dev`); `pnpm --filter @rollisle/client bench` runs it headless as a guard.
 */
import type { WebGLRenderer } from 'pixi.js';
import { createRulesetConfig } from '@rollisle/engine';
import { BoardView } from '../src/board/boardView.ts';
import type { Config, State } from '../src/board/model.ts';
import { createBoardApp } from '../src/board/pixiApp.ts';
import { colorNumber } from '../src/design/tokens.ts';
import { loadSkin } from '../src/skin/loadSkin.ts';
import { DEFAULT_ROOM_SKIN, packUrl } from '../src/skin/roomSkin.ts';

export interface LifeBenchResult {
  readonly seconds: number;
  /** Frames the life clock drew per second. */
  readonly lifeFps: number;
  /** CPU time of one life frame (step and render), p95 and max, in ms. */
  readonly frameP95: number;
  readonly frameMax: number;
  readonly drawsPerFrame: number;
  /** requestAnimationFrame calls per second, every ticker included. */
  readonly rafPerSecond: number;
  readonly resolution: number;
  /** Whether the skin's own life ran (spec §25 З610). */
  readonly skinLife: boolean;
}

const params = new URLSearchParams(location.search);
const seconds = Number(params.get('seconds') ?? '20');
const economy = params.get('economy') === '1';
const motion = params.get('motion') === 'reduced' ? 'reduced' : 'normal';
const out = document.getElementById('result') as HTMLPreElement;
const config = createRulesetConfig(40, 4) as unknown as Config;
const app = await createBoardApp({ width: 600, height: 390, background: colorNumber('surface-2') });
document.getElementById('board')?.append(app.canvas);
const view = new BoardView(app, config);

let draws = 0;
const gl = (app.renderer as WebGLRenderer).gl;
for (const name of ['drawElements', 'drawArrays'] as const) {
  const original = gl[name].bind(gl) as (...args: unknown[]) => void;
  (gl as unknown as Record<string, unknown>)[name] = (...args: unknown[]): void => {
    draws += 1;
    original(...args);
  };
}

const firstGroup = config.board.flatMap((c, i) =>
  c.kind === 'property' && c.group === 'A' ? [i] : [],
);
const state = {
  cells: config.board.map((c, i) => ({
    owner: c.kind === 'property' || c.kind === 'infra' ? i % 4 : null,
    level: firstGroup.includes(i) ? 3 : c.kind === 'property' && i % 3 === 0 ? 2 : 0,
    mortgage: null,
  })),
  seats: [],
  turn: { seat: 0 },
} as unknown as State;
view.render(state);

const key = __SKIN_DEV_KEY__;
if (key !== null) {
  const skin = await loadSkin({
    baseUrl: packUrl(params.get('skin') ?? DEFAULT_ROOM_SKIN),
    publicKey: key,
    allowDraft: true,
  });
  if (skin !== null) {
    await skin.rest;
    view.attachSkin(skin.manifest, skin.texture);
    view.render(state);
  }
}
view.placeTokens(new Map([1, 2, 3, 4, 5].map((p) => [p, p * 6])));
view.setActivePlayer(1);
view.setMotion(motion, economy);

// Every life frame ends in app.render(): time it from the clock's tick (the step runs just before).
const frameMs: number[] = [];
const frameDraws: number[] = [];
const render = app.render.bind(app);
let tickAt = 0;
app.render = (): void => {
  const d = draws;
  render();
  frameMs.push(performance.now() - tickAt);
  frameDraws.push(draws - d);
};
const rafOriginal = window.requestAnimationFrame.bind(window);
let rafs = 0;
window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
  rafs += 1;
  (window as Window & { __rafs?: number }).__rafs = rafs;
  return rafOriginal((t) => {
    tickAt = performance.now();
    cb(t);
  });
};

view.setLife(true);
const started = performance.now();
await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
const elapsed = (performance.now() - started) / 1000;
const skinLife = view.powerState.skinLife;
view.setLife(false);

const sorted = [...frameMs].sort((a, b) => a - b);
const p = (q: number): number =>
  Math.round((sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] ?? 0) * 10) /
  10;
const result: LifeBenchResult = {
  seconds,
  lifeFps: Math.round((frameMs.length / elapsed) * 10) / 10,
  frameP95: p(0.95),
  frameMax: p(1),
  drawsPerFrame:
    frameDraws.length === 0
      ? 0
      : Math.round((frameDraws.reduce((a, b) => a + b, 0) / frameDraws.length) * 10) / 10,
  rafPerSecond: Math.round((rafs / elapsed) * 10) / 10,
  resolution: app.renderer.resolution,
  skinLife,
};
out.textContent = JSON.stringify(result, null, 2);
out.dataset['done'] = 'true';
