/**
 * Default sounds of the UI kit (#91 decision 3): short tones synthesized in code, so the match has sound without any
 * file (and without a licence row) until a skin pack ships its own `sfx.*` files. Deterministic: the noise comes from a
 * fixed-seed generator, never from Math.random.
 */
import type { AnySfxId, IslandSfxId, SfxId } from './ids.ts';

type Wave = 'sine' | 'triangle' | 'square' | 'noise';

interface Note {
  /** Hz; ignored by noise. */
  readonly f: number;
  /** Start and length in ms. */
  readonly at: number;
  readonly ms: number;
  readonly wave: Wave;
  /** Peak gain 0–1. */
  readonly gain: number;
  /** Pitch glide over the note, in semitones. */
  readonly glide?: number;
  /** One-pole low-pass cutoff in Hz (noise only), to take the hiss off (sound audit M7). */
  readonly lp?: number;
}

const n = (
  f: number,
  at: number,
  ms: number,
  wave: Wave,
  gain: number,
  glide = 0,
  lp?: number,
): Note =>
  lp === undefined ? { f, at, ms, wave, gain, glide } : { f, at, ms, wave, gain, glide, lp };

/** C major steps from A4 = 440 Hz. */
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;
const D6 = 1174.66;
const B5 = 987.77;
const D5 = 587.33;
const A4 = 440;
const G4 = 392;
const E4 = 329.63;
const C4 = 261.63;

export const SOUNDS: Readonly<Record<SfxId, readonly Note[]>> = {
  // Sound audit M7 (D317): three knocks of the dice, noise under 3,5 kHz with a short wooden tone, not white hiss.
  'sfx.dice': [
    n(0, 0, 60, 'noise', 0.45, 0, 3500),
    n(1400, 0, 35, 'triangle', 0.16, -5),
    n(0, 120, 50, 'noise', 0.4, 0, 3500),
    n(1250, 120, 30, 'triangle', 0.14, -5),
    n(0, 220, 40, 'noise', 0.33, 0, 3500),
    n(1100, 220, 28, 'triangle', 0.12, -5),
  ],
  'sfx.double': [n(C5, 0, 90, 'triangle', 0.4), n(G5, 90, 160, 'triangle', 0.4)],
  // Sound audit M1: a faint octave so the hop is not only below a phone speaker's range.
  'sfx.hop': [n(A4, 0, 70, 'sine', 0.24, 3), n(A4 * 2, 0, 50, 'sine', 0.05, 3)],
  'sfx.buy': [n(E5, 0, 80, 'triangle', 0.4), n(C6, 80, 160, 'triangle', 0.35)],
  'sfx.coins.small': [n(C6, 0, 60, 'square', 0.12), n(C6 * 1.5, 50, 90, 'square', 0.1)],
  'sfx.coins.big': [
    n(C6, 0, 60, 'square', 0.14),
    n(C6 * 1.25, 60, 60, 'square', 0.12),
    n(C6 * 1.5, 120, 140, 'square', 0.12),
    n(0, 0, 200, 'noise', 0.08),
  ],
  'sfx.build.1': [n(G4, 0, 140, 'triangle', 0.4)],
  'sfx.build.2': [n(G4, 0, 110, 'triangle', 0.4), n(C5, 110, 160, 'triangle', 0.4)],
  'sfx.build.3': [
    n(G4, 0, 100, 'triangle', 0.4),
    n(C5, 100, 100, 'triangle', 0.4),
    n(E5, 200, 100, 'triangle', 0.4),
    n(C6, 300, 260, 'sine', 0.35),
  ],
  'sfx.group': [
    n(C5, 0, 120, 'triangle', 0.4),
    n(E5, 120, 120, 'triangle', 0.4),
    n(G5, 240, 120, 'triangle', 0.4),
    n(C6, 360, 360, 'triangle', 0.4),
  ],
  'sfx.card': [n(0, 0, 120, 'noise', 0.2), n(E5, 60, 120, 'sine', 0.2, 5)],
  // Sound audit M1 (D317): the low chord gets its octave and a fifth above, so a phone speaker still plays it.
  'sfx.global': [
    n(C4, 0, 300, 'sine', 0.26),
    n(G4, 0, 300, 'sine', 0.2),
    n(C5, 0, 300, 'triangle', 0.16),
    n(G5, 0, 260, 'sine', 0.1),
  ],
  'sfx.auction.tick': [n(C6, 0, 60, 'square', 0.16), n(C6, 0, 60, 'triangle', 0.22)],
  'sfx.auction.bid': [n(G5, 0, 80, 'triangle', 0.35, 2)],
  'sfx.auction.sold': [n(0, 0, 50, 'noise', 0.4), n(C5, 40, 240, 'triangle', 0.4)],
  'sfx.trade.in': [n(E5, 0, 90, 'sine', 0.35), n(A4 * 2, 110, 140, 'sine', 0.35)],
  // Sound audit H2 (D316): as loud as the dice, not 10 LU under them; a square for bite plus a triangle body, 120 ms.
  'sfx.timer.warn': [n(A4 * 2, 0, 120, 'square', 0.16), n(A4 * 2, 0, 120, 'triangle', 0.3)],
  'sfx.bankrupt': [
    n(G4, 0, 200, 'triangle', 0.36, -2),
    n(G5, 0, 200, 'triangle', 0.14, -2),
    n(E4, 200, 200, 'triangle', 0.36, -2),
    n(E5, 200, 200, 'triangle', 0.14, -2),
    n(C4, 400, 420, 'triangle', 0.36, -3),
    n(C5, 400, 420, 'triangle', 0.16, -3),
  ],
  'sfx.win': [
    n(C5, 0, 140, 'triangle', 0.4),
    n(E5, 140, 140, 'triangle', 0.4),
    n(G5, 280, 140, 'triangle', 0.4),
    n(C6, 420, 600, 'triangle', 0.4),
    n(G5, 420, 600, 'sine', 0.2),
  ],
  'sfx.lose': [
    n(E4, 0, 240, 'sine', 0.3),
    n(E5, 0, 240, 'triangle', 0.14),
    n(C4, 240, 420, 'sine', 0.3),
    n(C5, 240, 420, 'triangle', 0.14),
  ],
  'sfx.ui.tap': [n(E5, 0, 30, 'sine', 0.12)],
  // Redesign G6: the main action (CTA) answers a little lower and longer than a plain tap.
  'sfx.ui.confirm': [n(C5, 0, 60, 'sine', 0.14), n(G5, 20, 40, 'sine', 0.06)],
};

/** Island plan I-M8: the island's own short sounds (the sea is generated apart, `sea`). */
export const ISLAND_SOUNDS: Readonly<
  Record<Exclude<IslandSfxId, 'sfx.island.sea'>, readonly Note[]>
> = {
  // A dull «thock» of a clay pawn on a wooden tile: a low falling body, a short wooden knock, a breath of noise.
  // Sound audit M1 (D317): the body 5 dB lower and a knock at 900 Hz, so it is not the loudest thing in headphones and
  // not silent on a phone speaker.
  'sfx.island.land': [
    n(130, 0, 110, 'sine', 0.25, -7),
    n(G4, 0, 45, 'triangle', 0.16, -4),
    n(900, 0, 40, 'triangle', 0.22, -5),
    n(1800, 0, 25, 'sine', 0.06, -5),
    n(0, 0, 30, 'noise', 0.14, 0, 4000),
  ],
  // Paid to me: higher coins that end in a bell.
  'sfx.island.coins.in': [
    n(C6 * 1.5, 0, 50, 'square', 0.1),
    n(C6 * 2, 45, 60, 'square', 0.09),
    n(C6 * 2, 100, 420, 'sine', 0.2),
    n(C6 * 3, 100, 260, 'sine', 0.06),
  ],
  // Sound audit H1 (D316) «Твій хід»: a rising two-note bell in the band a phone speaker plays (G5 → D6, octave sheen).
  'sfx.island.turn': [
    n(G5, 0, 90, 'sine', 0.3),
    n(D6, 80, 260, 'sine', 0.34),
    n(D6 * 2, 80, 180, 'sine', 0.08),
    n(G5, 0, 90, 'triangle', 0.1),
  ],
  // Sound audit H2 (D316): the last two seconds, a fourth above the warning and doubled, so the warning climbs.
  'sfx.island.timer.last': [
    n(D6, 0, 70, 'square', 0.16),
    n(D6, 0, 70, 'triangle', 0.3),
    n(D6, 100, 90, 'square', 0.16),
    n(D6, 100, 90, 'triangle', 0.3),
  ],
  // Sound audit M5 (D318): moments that had no sound. Kept in the 500 Hz–2 kHz band a phone speaker plays.
  'sfx.island.trade.done': [
    n(C5, 0, 70, 'triangle', 0.3),
    n(G5, 70, 70, 'triangle', 0.3),
    n(C6, 140, 220, 'sine', 0.32),
  ],
  'sfx.island.trade.no': [
    n(E5, 0, 90, 'triangle', 0.26, -1),
    n(C5, 100, 170, 'triangle', 0.24, -2),
  ],
  // Sound audit r2 L5 (D400): an octave above, so a phone speaker plays it as loud as the other state cues.
  'sfx.island.debt': [
    n(D5, 0, 120, 'square', 0.1),
    n(D5, 0, 120, 'triangle', 0.26),
    n(D5 * 2, 0, 120, 'triangle', 0.14),
    n(A4, 140, 220, 'triangle', 0.28, -1),
    n(A4 * 2, 140, 220, 'triangle', 0.14, -1),
  ],
  'sfx.island.jail': [
    n(0, 0, 40, 'noise', 0.2, 0, 5000),
    n(620, 0, 180, 'square', 0.08, -3),
    n(930, 0, 160, 'triangle', 0.2, -3),
  ],
  'sfx.island.lastround': [
    n(G4, 0, 520, 'triangle', 0.18),
    n(G5, 0, 520, 'sine', 0.26),
    n(D6, 0, 320, 'sine', 0.08),
  ],
  'sfx.island.outbid': [n(G5, 0, 70, 'triangle', 0.3), n(D5, 70, 150, 'triangle', 0.3, -1)],
  'sfx.island.won': [
    n(0, 0, 50, 'noise', 0.3, 0, 4000),
    n(C5, 40, 120, 'triangle', 0.36),
    n(G5, 160, 240, 'triangle', 0.36),
  ],
  'sfx.island.join': [
    n(E5, 0, 80, 'sine', 0.3),
    n(B5, 90, 200, 'sine', 0.3),
    n(E5 * 4, 90, 150, 'sine', 0.05),
  ],
  // Sound audit r2 M4 (D398): an auction opened that I can bid in, two quick knocks of a gavel and a rising tone.
  'sfx.island.auction': [
    n(0, 0, 30, 'noise', 0.22, 0, 3000),
    n(C5, 0, 60, 'triangle', 0.3),
    n(G5, 70, 160, 'triangle', 0.3, 1),
  ],
  // Paid by me: lower and shorter, no ring. Sound audit r2 M3 (D397): 8 dB up, it sat under the hop of a bot's token.
  'sfx.island.coins.out': [n(G5, 0, 45, 'square', 0.27), n(E5, 40, 70, 'square', 0.22, -1)],
};

/** The sea's loop, in ms: long enough not to be heard as a loop, its swells dividing it evenly. */
export const SEA_MS = 12_000;

function notesOf(id: Exclude<AnySfxId, 'sfx.island.sea'>): readonly Note[] {
  return id in ISLAND_SOUNDS
    ? ISLAND_SOUNDS[id as keyof typeof ISLAND_SOUNDS]
    : SOUNDS[id as SfxId];
}

/** Length of a sound in ms. */
export function soundMs(id: AnySfxId): number {
  if (id === 'sfx.island.sea') return SEA_MS;
  return Math.max(...notesOf(id).map((x) => x.at + x.ms));
}

/**
 * The sea under a match (island audit 3 H6): brown noise that swells every 6 and 4 s, made to loop without a seam
 * (its first half second crossfades with what would follow its end). Mono, peak below 1.
 */
function sea(sampleRate: number): Float32Array<ArrayBuffer> {
  const len = Math.ceil((SEA_MS / 1000) * sampleRate);
  const fade = Math.floor(0.5 * sampleRate);
  const raw = new Float32Array(len + fade);
  const rnd = noise(0x5ea);
  let brown = 0;
  let swell = 0;
  // The swell takes seconds, so once a millisecond is enough: its sines on every sample were most of a 130 ms freeze at
  // the start of a match on a weak phone (З710).
  const hold = Math.max(1, Math.floor(sampleRate / 1000));
  for (let i = 0; i < raw.length; i++) {
    brown = (brown + 0.02 * rnd()) / 1.02;
    if (i % hold === 0) {
      const t = i / sampleRate;
      swell =
        0.35 + 0.4 * Math.sin((Math.PI * t) / 6) ** 2 + 0.25 * Math.sin((Math.PI * t) / 4) ** 2;
    }
    raw[i] = brown * 3.2 * swell;
  }
  const out = raw.slice(0, len);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = (raw[i] ?? 0) * k + (raw[len + i] ?? 0) * (1 - k);
  }
  return out;
}

/** Fixed-seed generator for the noise (deterministic, no Math.random). */
export function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 0x1_0000_0000) * 2 - 1;
  };
}

function wave(kind: Wave, phase: number, rnd: () => number): number {
  const p = phase - Math.floor(phase);
  switch (kind) {
    case 'sine':
      return Math.sin(2 * Math.PI * p);
    case 'triangle':
      return 1 - 4 * Math.abs(p - 0.5);
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'noise':
      return rnd();
  }
}

/** Mono samples of `id` at `sampleRate`, each note with a 5 ms attack and an exponential-like release. */
export function synthesize(id: AnySfxId, sampleRate: number): Float32Array<ArrayBuffer> {
  if (id === 'sfx.island.sea') return sea(sampleRate);
  const notes = notesOf(id);
  const out = new Float32Array(Math.ceil((soundMs(id) / 1000) * sampleRate));
  const rnd = noise(0x5eed);
  for (const x of notes) {
    const start = Math.floor((x.at / 1000) * sampleRate);
    const len = Math.floor((x.ms / 1000) * sampleRate);
    const attack = Math.max(1, Math.floor(0.005 * sampleRate));
    let phase = 0;
    // One-pole low-pass: y += a·(x − y), a = 1 − e^(−2π·fc/fs).
    const a = x.lp === undefined ? 1 : 1 - Math.exp((-2 * Math.PI * x.lp) / sampleRate);
    let y = 0;
    for (let i = 0; i < len && start + i < out.length; i++) {
      const t = i / len;
      const env = Math.min(1, i / attack) * (1 - t) * (1 - t);
      const f = x.f * 2 ** (((x.glide ?? 0) * t) / 12);
      phase += f / sampleRate;
      y += a * (wave(x.wave, phase, rnd) - y);
      out[start + i] = (out[start + i] ?? 0) + y * x.gain * env;
    }
  }
  return out;
}
