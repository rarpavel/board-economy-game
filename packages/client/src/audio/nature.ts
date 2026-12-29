/**
 * Sounds of nature made in code (spec §25 З580): birds, a cricket, waves and wind as mono samples within −1…1. All
 * deterministic (a fixed seed, never Math.random). Small birds sing at 2–5 kHz, above the game's cues
 * (500 Hz–2 kHz); the gull is lower but soft, long and sliding, so none is taken for «Твій хід» or a warning.
 */
import { noise } from './synth.ts';

type Samples = Float32Array<ArrayBuffer>;

/** One whistled note: start s, length s, from Hz, to Hz, level, warble depth (0–1) at `warbleHz`. */
type Chirp = readonly [
  at: number,
  len: number,
  from: number,
  to: number,
  level: number,
  warble?: number,
  warbleHz?: number,
];

function chirps(rate: number, notes: readonly Chirp[], overtone = 0.08): Samples {
  const end = Math.max(...notes.map(([at, len]) => at + len));
  const out = new Float32Array(Math.ceil(end * rate));
  for (const [at, len, from, to, level, warble = 0, warbleHz = 0] of notes) {
    const start = Math.floor(at * rate);
    const count = Math.floor(len * rate);
    let phase = 0;
    for (let i = 0; i < count && start + i < out.length; i++) {
      const t = i / count;
      const wave = Math.sin(2 * Math.PI * warbleHz * (i / rate));
      phase += (2 * Math.PI * from * (to / from) ** t * (1 + 0.06 * warble * wave)) / rate;
      const env = Math.sin(Math.PI * t) ** 1.2 * (1 - 0.5 * warble * (0.5 + 0.5 * wave));
      const v = Math.sin(phase) + overtone * Math.sin(2 * phase);
      out[start + i] = (out[start + i] ?? 0) + (v / (1 + overtone)) * env * level;
    }
  }
  return out;
}

/** A lark far up: a run of quick notes that climbs and falls. */
export function lark(rate: number): Samples {
  const rnd = noise(0x1a4c);
  const notes: Chirp[] = [];
  let at = 0;
  for (let i = 0; i < 26; i++) {
    const height = 3000 + 900 * Math.sin(i / 4) + 260 * rnd();
    const len = 0.05 + 0.03 * (1 + rnd());
    const loud = Math.sin((Math.PI * (i + 1)) / 27);
    notes.push([
      at,
      len,
      height,
      height * (1 + 0.18 * rnd()),
      0.35 + 0.5 * loud,
      i % 5 === 4 ? 1 : 0,
      38,
    ]);
    at += len + 0.015 + 0.03 * (1 + rnd()) * (i % 7 === 6 ? 3 : 1);
  }
  return chirps(rate, notes);
}

/** A great tit: «tea-cher» two or three times. */
export function tit(rate: number): Samples {
  const notes: Chirp[] = [];
  for (let i = 0; i < 3; i++) {
    notes.push([i * 0.42, 0.13, 4300, 4150, 0.75], [i * 0.42 + 0.17, 0.17, 3250, 3150, 0.85]);
  }
  return chirps(rate, notes);
}

/** A field cricket: six short trills. */
export function cricket(rate: number): Samples {
  const notes: Chirp[] = [];
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 4; k++)
      notes.push([i * 0.55 + k * 0.034, 0.026, 4500, 4450, 0.5 + 0.1 * k]);
  }
  return chirps(rate, notes);
}

/** Small shore birds: a few thin falling peeps. */
export function peep(rate: number): Samples {
  return chirps(rate, [
    [0, 0.09, 3700, 3100, 0.6],
    [0.16, 0.09, 3800, 3150, 0.8],
    [0.32, 0.09, 3700, 3050, 0.7],
    [0.62, 0.07, 3500, 3000, 0.45],
  ]);
}

/** A small robot of the colony talking to itself: a few quick curious beeps, high above the cues. */
export function robot(rate: number): Samples {
  return chirps(rate, [
    [0, 0.09, 2700, 3300, 0.6],
    [0.13, 0.07, 3400, 3000, 0.7],
    [0.24, 0.16, 2600, 3900, 0.8, 0.6, 22],
    [0.62, 0.08, 3200, 3200, 0.45],
    [0.74, 0.12, 3600, 2800, 0.5],
  ]);
}

/** A shooting star: one thin whistle that falls for two seconds and is gone. */
export function shootingStar(rate: number): Samples {
  return chirps(rate, [[0, 2.2, 4600, 2300, 0.8, 0.3, 9]], 0.02);
}

/** Bubbles on their way up: a run of tiny quick blips, each sliding upward, far over the cues. */
export function bubbles(rate: number): Samples {
  const rnd = noise(0xb0bb);
  const notes: Chirp[] = [];
  let at = 0;
  for (let i = 0; i < 14; i++) {
    const from = 2300 + 500 * (1 + rnd());
    const loud = Math.sin((Math.PI * (i + 1)) / 15);
    notes.push([at, 0.045 + 0.015 * (1 + rnd()), from, from * 1.5, 0.3 + 0.6 * loud]);
    at += 0.07 + 0.06 * (1 + rnd());
  }
  return chirps(rate, notes, 0);
}

/** A whale far out in the deep: three long low calls that slide, all under the cues. */
export function whale(rate: number): Samples {
  return chirps(
    rate,
    [
      [0, 2.4, 150, 290, 0.8, 0.25, 4],
      [2.7, 1.7, 310, 210, 0.7, 0.3, 5],
      [4.8, 2.6, 230, 140, 0.6, 0.2, 3.5],
    ],
    0.2,
  );
}

/** A gull over the water: long nasal calls that break upward and fall, then shorter ones. */
export function gull(rate: number): Samples {
  const calls: readonly (readonly [number, number, number])[] = [
    [0, 0.62, 0.8],
    [0.85, 0.42, 1],
    [1.38, 0.34, 0.85],
    [1.82, 0.28, 0.6],
  ];
  const out = new Float32Array(Math.ceil(2.2 * rate));
  for (const [at, len, level] of calls) {
    const start = Math.floor(at * rate);
    const count = Math.floor(len * rate);
    let phase = 0;
    for (let i = 0; i < count && start + i < out.length; i++) {
      const t = i / count;
      const f = 1050 + 520 * Math.sin(Math.PI * Math.min(1, t * 1.5) ** 0.7) - 180 * t;
      phase += (2 * Math.PI * f) / rate;
      const env = Math.sin(Math.PI * t) ** 0.7;
      const v =
        0.5 * Math.sin(phase) +
        0.34 * Math.sin(2 * phase) +
        0.2 * Math.sin(3 * phase) +
        0.08 * Math.sin(4 * phase);
      out[start + i] = (out[start + i] ?? 0) + v * env * level * 0.85;
    }
  }
  return out;
}

/** A wave on the sand: it rises for a second and draws back for four, the hiss closing as it goes. */
export function surf(rate: number): Samples {
  const len = Math.ceil(5.5 * rate);
  const out = new Float32Array(len);
  const rnd = noise(0x5a4d);
  let low = 0;
  let deep = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const env = t < 1.1 ? Math.sin((Math.PI / 2) * (t / 1.1)) ** 2 : ((5.5 - t) / 4.4) ** 2;
    const cutoff = 500 + 2200 * env;
    low += (1 - Math.exp((-2 * Math.PI * cutoff) / rate)) * (rnd() - low);
    deep += (1 - Math.exp((-2 * Math.PI * 120) / rate)) * (low - deep);
    out[i] = (low - deep) * env;
  }
  return out;
}

/** The wind's loop, in seconds: two slow swells that divide it evenly. */
export const WIND_S = 16;

/** Wind around `hz`: soft noise that comes and goes, made to loop without a seam. */
export function wind(rate: number, hz: number): Samples {
  const len = Math.ceil(WIND_S * rate);
  const fade = Math.floor(rate);
  const raw = new Float32Array(len + fade);
  const rnd = noise(0x317d);
  const a = 1 - Math.exp((-2 * Math.PI * hz) / rate);
  let one = 0;
  let two = 0;
  let deep = 0;
  let swell = 0;
  // The swell takes seconds: once a millisecond is enough, and a weak phone does not stop for its sines (З710).
  const hold = Math.max(1, Math.floor(rate / 1000));
  for (let i = 0; i < raw.length; i++) {
    one += a * (rnd() - one);
    two += a * (one - two);
    deep += (a / 4) * (two - deep);
    if (i % hold === 0) {
      const t = i / rate;
      swell =
        0.3 +
        0.45 * Math.sin((Math.PI * t) / 8) ** 2 +
        0.25 * Math.sin((3 * Math.PI * t) / 16) ** 2;
    }
    raw[i] = (two - deep) * 2.4 * swell;
  }
  const out = raw.slice(0, len);
  for (let i = 0; i < fade; i++) {
    // Equal-power crossfade: the two ends are unrelated noise.
    const k = (Math.PI / 2) * (i / fade);
    out[i] = (raw[i] ?? 0) * Math.sin(k) + (raw[len + i] ?? 0) * Math.cos(k);
  }
  return out;
}

/** Steam let off somewhere behind the houses: a soft hiss of three seconds that swells quickly and dies slowly. */
export function steam(rate: number): Samples {
  const seconds = 3;
  const len = Math.ceil(seconds * rate);
  const out = new Float32Array(len);
  const rnd = noise(0x57ea);
  const a = 1 - Math.exp((-2 * Math.PI * 5200) / rate);
  const b = 1 - Math.exp((-2 * Math.PI * 2400) / rate);
  let high = 0;
  let low = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const env = t < 0.5 ? Math.sin(Math.PI * t) ** 2 : ((seconds - t) / (seconds - 0.5)) ** 2.4;
    high += a * (rnd() - high);
    low += b * (high - low);
    out[i] = (high - low) * env;
  }
  return out;
}
