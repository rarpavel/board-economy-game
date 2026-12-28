/**
 * Renders a skin's soundtrack to a WAV file faster than real time, with the game's own code (src/audio/soundtrack.ts)
 * on an OfflineAudioContext in the installed Chromium. For listening and for measuring loudness (score/README.md).
 *
 *   node scripts/soundtrack-preview.ts <skin> <out.wav> [seconds=240] [piece=0] [--match]
 *
 * `--match`: the mix of a match at the default volumes: the sea, the limiter, dice, hops, coins and «Твій хід».
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [skin, out, seconds = '240', piece = '0'] = args;
if (skin === undefined || out === undefined) {
  console.error('usage: soundtrack-preview.ts <skin> <out.wav> [seconds] [piece] [--match]');
  process.exit(2);
}
const match = process.argv.includes('--match');
const RATE = 44_100;

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  root: join(import.meta.dirname, '..'),
  cacheDir: join(
    import.meta.dirname,
    '..',
    'node_modules',
    '.vite-soundtrack',
    String(process.pid),
  ),
  optimizeDeps: { noDiscovery: true },
  server: { port: 0, host: '127.0.0.1', hmr: false },
});
await server.listen();
const url = server.resolvedUrls?.local[0] ?? '';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // A page of the same origin without the app in it.
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<p></p>' }));
  await page.goto(`${url}blank`);
  const base64 = await page.evaluate(
    async ({ skin, seconds, piece, match, rate }) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { Soundtrack } = await load('/src/audio/soundtrack.ts');
      const { loadScore } = await load('/src/audio/score/index.ts');
      const { synthesize } = await load('/src/audio/synth.ts');
      const { SEA_GAIN, OTHERS_GAIN } = await load('/src/audio/engine.ts');
      const ctx = new OfflineAudioContext(2, seconds * rate, rate);
      let bus: AudioNode = ctx.destination;
      const play = (id: string, at: number, level: number, to: AudioNode, loop = false) => {
        const samples = synthesize(id, rate);
        const b = ctx.createBuffer(1, samples.length, rate);
        b.copyToChannel(samples, 0);
        const s = new AudioBufferSourceNode(ctx, { buffer: b, loop });
        s.connect(new GainNode(ctx, { gain: level })).connect(to);
        s.start(at);
      };
      if (match) {
        const limiter = new DynamicsCompressorNode(ctx, {
          threshold: -6,
          knee: 0,
          ratio: 20,
          attack: 0.003,
          release: 0.1,
        });
        limiter.connect(ctx.destination);
        const music = new GainNode(ctx, { gain: 0.5 });
        music.connect(limiter);
        bus = music;
        play('sfx.island.sea', 0, SEA_GAIN, music, true);
        const effects = new GainNode(ctx, { gain: 0.8 });
        effects.connect(limiter);
        for (let t = 8, turn = 0; t < seconds - 6; t += 9, turn++) {
          const mine = turn % 3 === 0;
          const level = mine ? 1 : OTHERS_GAIN;
          if (mine) play('sfx.island.turn', t, 1, effects);
          play('sfx.dice', t + 2, level, effects);
          for (let i = 0; i < 7; i++) play('sfx.hop', t + 3 + i * 0.16, level, effects);
          play('sfx.island.land', t + 4.1, level, effects);
          play(mine ? 'sfx.buy' : 'sfx.coins.small', t + 5, 1, effects);
        }
      }
      const track = new Soundtrack(ctx, bus, await loadScore(skin), { piece, bar: 0 });
      track.advance(seconds);
      if (match) {
        for (let t = 8; t < seconds - 6; t += 27)
          void ctx.suspend(t).then(() => {
            track.hush();
            return ctx.resume();
          });
      }
      const done = await ctx.startRendering();
      const [l, r] = [done.getChannelData(0), done.getChannelData(1)];
      const pcm = new Int16Array(l.length * 2);
      for (let i = 0; i < l.length; i++) {
        pcm[2 * i] = Math.max(-1, Math.min(1, l[i] ?? 0)) * 32767;
        pcm[2 * i + 1] = Math.max(-1, Math.min(1, r[i] ?? 0)) * 32767;
      }
      const text = await new Promise<string>((ok) => {
        const reader = new FileReader();
        reader.onload = () => ok(String(reader.result));
        reader.readAsDataURL(new Blob([pcm]));
      });
      return text.slice(text.indexOf(',') + 1);
    },
    { skin, seconds: Number(seconds), piece: Number(piece), match, rate: RATE },
  );
  const pcm = Buffer.from(base64, 'base64');
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  writeFileSync(out, Buffer.concat([head, pcm]));
  console.log(`${out}: ${skin}, ${seconds} s from piece ${piece}${match ? ', match mix' : ''}`);
} finally {
  await browser.close();
  await server.close();
}
