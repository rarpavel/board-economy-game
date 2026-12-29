/**
 * Flashes on the board (issue 108, WCAG 2.3.1, spec §25 З771): the real BoardView on a room's skin, stepped by hand,
 * every frame read by the flash meter. The camera stands still, `?camera=slides`
 * apart: that one measures the own turn's camera, whose slide moves details over every spot of the picture.
 *
 * - `?skin=skin.space`: the skin.
 * - `?size=phone|desktop|wide|large|huge`: the board's size on the page; `huge` is that of a 4K monitor without scaling.
 * - `?scene=life`: a minute of a still board, the skin's rare scenes included; `?scene=play`: every event of a match that
 *   lights something up, with nothing between them, to the finale.
 * - `?camera=near`: from as close as an own turn brings it, where every effect is larger.
 * - `?motion=fast|reduced`: «Швидкі», «Менше руху»; `?speed=2`: the catch-up that plays events twice as fast.
 * - `?fps=60`: frames a second.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { BoardView } from '../src/board/boardView.ts';
import type { Config, State } from '../src/board/model.ts';
import { diceLook } from '../src/board/looks.ts';
import { loadPieces } from '../src/board/pieces.ts';
import { createBoardApp } from '../src/board/pixiApp.ts';
import { colorNumber } from '../src/design/tokens.ts';
import { advanceMotion } from '../src/motion/clock.ts';
import { dropTotal } from '../src/motion/durations.ts';
import { zoomFor } from '../src/motion/cues.ts';
import { hopTotal, LEAP_MS, LEAVE_MS, TIMING } from '../src/motion/timing.ts';
import { loadSkin } from '../src/skin/loadSkin.ts';
import { DEFAULT_ROOM_SKIN, packUrl } from '../src/skin/roomSkin.ts';
import { FlashMeter, SPOT, type FlashReport } from './flashMeter.ts';

export interface FlashBenchResult extends FlashReport {
  readonly frames: number;
  readonly skinLife: boolean;
}

const LIFE_MS = 60_000;
/** The canvas is 600 board px wide and scaled to its slot (BoardCanvas), here in CSS px. */
const BOARD_WIDTH = 600;
const SIZES: Record<string, readonly [number, number]> = {
  phone: [360, 640],
  desktop: [1080, 800],
  wide: [1560, 1000],
  large: [1816, 1300],
  huge: [3096, 1900],
};

const params = new URLSearchParams(location.search);
const scene = params.get('scene') ?? 'life';
const STEP_MS = 1000 / Number(params.get('fps') ?? '60');
const motion = params.get('motion');
const mode = motion === 'fast' || motion === 'reduced' ? motion : 'normal';
const speed = Number(params.get('speed') ?? '1');
/** The camera stands over the whole board or, `near`, where an own turn brings it: effects are larger there. */
const near = params.get('camera') === 'near';
const slides = params.get('camera') === 'slides';
const [width, height] = SIZES[params.get('size') ?? 'phone'] ?? [360, 640];
const out = document.getElementById('result') as HTMLPreElement;
const config = createRulesetConfig(40, 4) as unknown as Config;
const app = await createBoardApp({
  width: 600,
  height: 390,
  background: colorNumber('island-water'),
});
document.getElementById('board')?.append(app.canvas);
const view = new BoardView(app, config);

const levels = config.board.map((c, i): 0 | 1 | 2 | 3 =>
  scene === 'life' && c.kind === 'property' ? (i % 2 === 0 ? 3 : 2) : 0,
);
const state = (): State =>
  ({
    cells: config.board.map((c, i) => ({
      owner: c.kind === 'property' || c.kind === 'infra' ? i % 4 : null,
      level: levels[i],
      mortgage: null,
    })),
    seats: [],
    turn: { seat: 0 },
  }) as unknown as State;
view.render(state());
// The clay dice and pawns the match draws, and every dice material, one a player.
const pieces = await loadPieces();
if (pieces === null) throw new Error('no pieces');
view.attachPieces(pieces);
view.setLooks(
  new Map(
    ['base', 'oak', 'painted-ceramic', 'river-glass'].map((id, k) => [
      k + 1,
      { pawn: null, pawnSet: null, dice: diceLook(`diceMaterial.${id}`) },
    ]),
  ),
);
const key = __SKIN_DEV_KEY__;
if (key === null) throw new Error('no dev skins');
const skin = await loadSkin({
  baseUrl: packUrl(params.get('skin') ?? DEFAULT_ROOM_SKIN),
  publicKey: key,
  allowDraft: true,
});
if (skin === null) throw new Error('the skin did not load');
await skin.rest;
view.attachSkin(skin.manifest, skin.texture);
view.render(state());
const positions = new Map([1, 2, 3, 4].map((p) => [p, p * 6]));
view.placeTokens(positions);
view.setActivePlayer(1);
const css = width / BOARD_WIDTH;
// Half the pixels each way: the meter's spots are four CSS px, and software WebGL draws a quarter of the work.
view.resize(BOARD_WIDTH, height / css, css / 2);
view.setDisplayScale(css);
view.setMotion(mode, false);

// Time comes from the loop below only: the life clock never gets a frame of its own.
window.requestAnimationFrame = () => 0;
view.setLife(true);
// The skin's life is a module of its own; a skin without one never has it.
for (let i = 0; i < 20 && !view.powerState.skinLife; i++)
  await new Promise((resolve) => setTimeout(resolve, 50));
const { skinLife } = view.powerState;
app.ticker.stop();

const columns = Math.floor(width / SPOT);
const rows = Math.floor(height / SPOT);
const small = new OffscreenCanvas(columns, rows).getContext('2d', { willReadFrequently: true });
if (small === null) throw new Error('no 2d canvas');
small.imageSmoothingQuality = 'high';
const meter = new FlashMeter(columns, rows);
let frames = 0;

function see(): void {
  app.render();
  small?.drawImage(app.canvas, 0, 0, columns, rows);
  const { data } = (small as OffscreenCanvasRenderingContext2D).getImageData(0, 0, columns, rows);
  meter.frame(data, frames * STEP_MS);
  frames += 1;
}

/** Plays `ms` of the board's own frames, as the motion queue does. */
function play(ms: number): void {
  for (let t = 0; t < ms / speed; t += STEP_MS) {
    advanceMotion(STEP_MS);
    view.frame(STEP_MS);
    see();
  }
}

const cellsOf = (group: string): number[] =>
  config.board.flatMap((c, i) => (c.kind === 'property' && c.group === group ? [i] : []));

/** One turn after another with nothing between the events: a match itself waits for its players. */
function match(): void {
  const T = TIMING[mode];
  const group = cellsOf('A');
  const [first = 1] = group;
  if (near) {
    view.focusBuilt(group[1] ?? first);
    view.snapCamera();
  }
  view.dropTokens(dropTotal(4, mode) / speed);
  play(dropTotal(4, mode));
  for (let turn = 0; turn < 4; turn++) {
    const player = turn + 1;
    const to = group[turn % group.length] ?? first;
    // The longest move by the dice, as far as the camera ever goes in one hop.
    const from = (to - 12 + config.board.length) % config.board.length;
    view.setActivePlayer(player);
    positions.set(player, from);
    view.placeTokens(positions);
    view.hideDice();
    if (slides) view.focusToken(player, zoomFor(12));
    view.roll([6, 6], '×2', T.dice / speed, mode === 'reduced', player, turn);
    play(T.dice);
    const hop = hopTotal(12, mode);
    view.hideDice(hop / speed);
    if (slides) view.followToken(player, zoomFor(12));
    view.hop(player, from, to, hop / speed, true, mode);
    play(hop);
    positions.set(player, to);
    view.arrived(to, player);
    view.payMoney(player, null, 250, T.rent / speed);
    // A salary comes in the same frame.
    view.payMoney(null, player, 200, T.rent / speed);
    view.propertyTaken(to, player, group);
    play(T.buy);
    view.bounce(to);
    view.markRent(to);
    view.payMoney(player, (player % 4) + 1, 250, T.rent / speed);
    play(T.rent);
    view.globalWave();
    play(T.card);
    view.mortgageChanged(to, turn % 2 === 0);
    view.leap(player, 10, LEAP_MS[mode] / speed);
    play(LEAP_MS[mode]);
  }
  // Every building of the group grows to the top and is sold again, one event at a time.
  for (const to of [1, 2, 3, 2, 1, 0] as const)
    for (const cell of group) {
      const from = levels[cell] ?? 0;
      levels[cell] = to;
      // A run of sales goes at half the slot (motion/durations.ts).
      const slot = to < from ? T.build / 2 : T.build;
      view.changeLevel(cell, from, to, slot / speed);
      play(slot);
      view.render(state());
    }
  view.lowerFlags();
  view.playerLeft(4, LEAVE_MS[mode] / speed);
  play(LEAVE_MS[mode]);
  view.finale(1);
  if (!slides) view.snapCamera();
  play(3000 * speed);
}

if (scene === 'play') match();
else {
  // The clock of a still board: it also lets the skin's rare scenes begin.
  const still = view as unknown as { lifeFrame(dtMs: number): void };
  for (let t = 0; t < LIFE_MS; t += STEP_MS) {
    still.lifeFrame(STEP_MS);
    see();
  }
}
const result: FlashBenchResult = { ...meter.report, frames, skinLife };
out.textContent = JSON.stringify(result);
out.dataset['done'] = 'true';
