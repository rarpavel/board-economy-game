/**
 * #117 decision 6: one board state drawn with a room skin's pack, no server. `?skin=skin.island&w=360&h=640` draws it
 * at that size and writes the mean colour of the five Z19 regions (water, shore, ground, centre, ornament) as JSON for
 * `e2e-bench/skins.e2e.ts`. Open `/bench/skins.html?skin=skin.island` on `pnpm --filter @rollisle/client dev` to look.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { BoardView, boardIsland } from '../src/board/boardView.ts';
import type { Config, State } from '../src/board/model.ts';
import type { Point } from '../src/board/path.ts';
import { loadPieces } from '../src/board/pieces.ts';
import { createBoardApp } from '../src/board/pixiApp.ts';
import { colorNumber } from '../src/design/tokens.ts';
import { loadSkin } from '../src/skin/loadSkin.ts';
import { packUrl } from '../src/skin/roomSkin.ts';

const q = new URLSearchParams(location.search);
const width = Number(q.get('w') ?? '600');
const height = Number(q.get('h') ?? '390');
/** `&still=1&w=720&h=460` at 2× is the hub's still (`hub/still.webp` of the pack): the built-up board without seat marks. */
const still = q.has('still');
const out = document.getElementById('result') as HTMLPreElement;
const config = createRulesetConfig(40, 4) as unknown as Config;
const app = await createBoardApp({ width, height, background: colorNumber('surface-2') });
document.getElementById('board')?.append(app.canvas);
const view = new BoardView(app, config);
const levels = [0, 1, 0, 2, 3, 0, 0, 0, 0, 1, 2, 3, 0, 3, 2, 1, 0, 1, 0, 2, 3, 0, 0, 0, 0, 3, 2, 1];
const state = {
  cells: config.board.map((_, i) => ({
    owner: still ? null : i % 3 === 0 ? 0 : 1,
    level: levels[i] ?? 0,
    mortgage: null,
  })),
  seats: [],
} as unknown as State;
view.render(state);
const pieces = await loadPieces();
if (pieces !== null) view.attachPieces(pieces);
const key = __SKIN_DEV_KEY__;
if (key !== null) {
  const skin = await loadSkin({
    baseUrl: packUrl(q.get('skin') ?? 'skin.ua'),
    publicKey: key,
    allowDraft: true,
  });
  if (skin !== null) {
    await skin.rest;
    view.attachSkin(skin.manifest, skin.texture);
    view.render(state);
  }
}

// Sample points from the same geometry as BoardView.
const geo = boardIsland(width, height);
const c: Point = geo.centre;
/** The nearest point of the shore, and the cliff face under it. */
const low = geo.shore.reduce((a, p) => (p.y > a.y ? p : a), c);
const lowCliff = geo.cliff.reduce((a, p) => (p.y > a.y ? p : a), c);
const edge = geo.plaza.reduce((a, p) => (p.x > a.x ? p : a), c);
const along = (k: number): Point => ({ x: c.x + (edge.x - c.x) * k, y: c.y + (edge.y - c.y) * k });
const regions: Record<string, { x: number; y: number; r: number }> = {
  water: { x: Math.round(width * 0.5), y: 4, r: 3 },
  // The shore's face: half way down the cliff at the island's near side.
  shore: { x: low.x, y: (low.y + lowCliff.y) / 2, r: 2 },
  // The plaza, near its edge: clear of the centre piece.
  ground: { ...along(0.8), r: 3 },
  // The middle of the centre piece, the volcano's cone or the fair's well and roofs, not one plank or stone of it.
  centre: { x: c.x, y: c.y, r: width * 0.03 },
  // The shell of the top-left ornament (ornament.webp: shell at 104,20 of 120×60; sprite 0.07 of the width).
  ornament: {
    x: width * 0.07 + (44 / 120) * width * 0.07,
    y: height * 0.08 - (10 / 60) * width * 0.035,
    r: Math.max(1.5, width * 0.003),
  },
};

app.render();
const shot = document.createElement('canvas');
shot.width = app.canvas.width;
shot.height = app.canvas.height;
const ctx = shot.getContext('2d') as CanvasRenderingContext2D;
ctx.drawImage(app.canvas, 0, 0);
const k = app.canvas.width / width;
const mean: Record<string, [number, number, number]> = {};
for (const [name, r] of Object.entries(regions)) {
  const s = Math.max(1, Math.round(r.r * k));
  const d = ctx.getImageData(Math.round(r.x * k) - s, Math.round(r.y * k) - s, 2 * s, 2 * s).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4)
    for (let j = 0; j < 3; j++) sum[j] = (sum[j] ?? 0) + (d[i + j] ?? 0);
  const n = d.length / 4;
  mean[name] = [
    Math.round((sum[0] ?? 0) / n),
    Math.round((sum[1] ?? 0) / n),
    Math.round((sum[2] ?? 0) / n),
  ];
}
out.textContent = JSON.stringify(mean);
out.dataset['done'] = 'true';
