/** Probe version: PixiJS alone, no code or art of the game. */
import { Application, Container, Sprite, Texture } from 'pixi.js';

const params = new URLSearchParams(location.search);
const layers = Number(params.get('layers') ?? '2');
const frames = Number(params.get('frames') ?? '40');
const out = document.getElementById('result') as HTMLPreElement;
const app = new Application();
await app.init({
  width: 600,
  height: 390,
  background: 0xffffff,
  antialias: params.get('msaa') === '1',
  resolution: window.devicePixelRatio,
  autoDensity: true,
  preference: 'webgl',
  autoStart: false,
});
document.getElementById('board')?.append(app.canvas);

const textures = Array.from({ length: 8 }, (_, k) => {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  for (let i = 0; i < 64; i += 1) {
    g.fillStyle = `hsla(${(i * 47 + k * 31) % 360}, 70%, 60%, 0.7)`;
    g.beginPath();
    g.arc((i % 8) * 128 + 64, (i >> 3) * 128 + 64, 60, 0, 7);
    g.fill();
  }
  const t = Texture.from(c);
  t.source.autoGenerateMipmaps = true;
  t.source.updateMipmaps();
  t.source.scaleMode = 'linear';
  return t;
});
const stage = new Container();
app.stage.addChild(stage);
for (let l = 0; l < layers; l += 1)
  for (let i = 0; i < 24; i += 1) {
    const s = new Sprite(textures[(i + l) % 8]);
    s.setSize(100, 97.5);
    s.position.set((i % 6) * 100, Math.floor(i / 6) * 97.5);
    stage.addChild(s);
  }
const dot = new Sprite(textures[0]);
dot.setSize(30, 30);
stage.addChild(dot);
const times: number[] = [];
let last = 0;
await new Promise<void>((resolve) => {
  const step = (now: number): void => {
    if (last !== 0) times.push(now - last);
    last = now;
    dot.x = (times.length * 7) % 570;
    app.render();
    if (times.length >= frames) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});
const steady = times.slice(10);
out.textContent = JSON.stringify(steady.reduce((a, b) => a + b, 0) / steady.length);
out.dataset['done'] = 'true';
