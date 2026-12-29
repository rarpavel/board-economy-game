/**
 * The benches' yardstick for the machine they run on (e2e-bench/machine.ts, issue 341): PixiJS alone draws eight
 * layers of small mipmapped sprites over a canvas of the bench's size. No code, art or settings of the game, so a slower
 * game does not move it. `?layers=N` (default 8). Prints the mean ms between frames.
 */
import { Application, Sprite, Texture } from 'pixi.js';

const WIDTH = 600;
const HEIGHT = 390;
const COLUMNS = 6;
const ROWS = 4;
const TEXTURES = 8;
const SIDE = 1024;
const FRAMES = 40;
/** The first frames compile the shader and upload the textures. */
const WARM_UP = 10;

const layers = Number(new URLSearchParams(location.search).get('layers') ?? '8');
const out = document.getElementById('result') as HTMLPreElement;
const app = new Application();
await app.init({
  width: WIDTH,
  height: HEIGHT,
  background: 0xffffff,
  antialias: false,
  resolution: window.devicePixelRatio,
  autoDensity: true,
  preference: 'webgl',
  autoStart: false,
});
document.getElementById('board')?.append(app.canvas);

const textures = Array.from({ length: TEXTURES }, (_, k) => {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  // Half-transparent discs, 8 × 8: something to blend and to filter.
  for (let i = 0; i < 64; i += 1) {
    g.fillStyle = `hsla(${(i * 47 + k * 31) % 360}, 70%, 60%, 0.7)`;
    g.beginPath();
    g.arc((i % 8) * 128 + 64, (i >> 3) * 128 + 64, 60, 0, 2 * Math.PI);
    g.fill();
  }
  const texture = Texture.from(canvas);
  texture.source.autoGenerateMipmaps = true;
  texture.source.updateMipmaps();
  return texture;
});
for (let layer = 0; layer < layers; layer += 1)
  for (let i = 0; i < COLUMNS * ROWS; i += 1) {
    const sprite = new Sprite(textures[(i + layer) % TEXTURES]);
    sprite.setSize(WIDTH / COLUMNS, HEIGHT / ROWS);
    sprite.position.set(
      (i % COLUMNS) * (WIDTH / COLUMNS),
      Math.floor(i / COLUMNS) * (HEIGHT / ROWS),
    );
    app.stage.addChild(sprite);
  }
// Something moves, so every frame is a new picture.
const dot = new Sprite(textures[0]);
dot.setSize(30, 30);
app.stage.addChild(dot);

const times: number[] = [];
let last = 0;
await new Promise<void>((resolve) => {
  const step = (now: number): void => {
    if (last !== 0) times.push(now - last);
    last = now;
    dot.x = (times.length * 7) % (WIDTH - 30);
    app.render();
    if (times.length === FRAMES) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});
// The mean, not the median: frames fall on display ticks, so a median jumps between them.
const steady = times.slice(WARM_UP);
out.textContent = JSON.stringify(steady.reduce((a, b) => a + b, 0) / steady.length);
out.dataset['done'] = 'true';
