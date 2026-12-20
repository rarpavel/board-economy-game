/**
 * Default sounds of the UI kit (#91 decision 3): short tones synthesized in code, so the match has sound without any
 * file (and without a licence row) until a skin pack ships its own `sfx.*` files. Deterministic: the noise comes from a
 * fixed-seed generator, never from Math.random.
 */
import type { SfxId } from './ids.ts';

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
}

const n = (f: number, at: number, ms: number, wave: Wave, gain: number, glide = 0): Note => ({
  f,
  at,
  ms,
  wave,
  gain,
  glide,
});

/** C major steps from A4 = 440 Hz. */
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;
const A4 = 440;
const G4 = 392;
const E4 = 329.63;
const C4 = 261.63;

export const SOUNDS: Readonly<Record<SfxId, readonly Note[]>> = {
  'sfx.dice': [
    n(0, 0, 60, 'noise', 0.35),
    n(0, 120, 50, 'noise', 0.3),
    n(0, 220, 40, 'noise', 0.25),
  ],
  'sfx.double': [n(C5, 0, 90, 'triangle', 0.4), n(G5, 90, 160, 'triangle', 0.4)],
  'sfx.hop': [n(A4, 0, 70, 'sine', 0.25, 3)],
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
  'sfx.global': [n(C4, 0, 300, 'sine', 0.35), n(G4, 0, 300, 'sine', 0.25)],
  'sfx.auction.tick': [n(C6, 0, 40, 'square', 0.12)],
  'sfx.auction.bid': [n(G5, 0, 80, 'triangle', 0.35, 2)],
  'sfx.auction.sold': [n(0, 0, 50, 'noise', 0.4), n(C5, 40, 240, 'triangle', 0.4)],
  'sfx.trade.in': [n(E5, 0, 90, 'sine', 0.35), n(A4 * 2, 110, 140, 'sine', 0.35)],
  'sfx.timer.warn': [n(A4 * 2, 0, 70, 'square', 0.12)],
  'sfx.bankrupt': [
    n(G4, 0, 200, 'triangle', 0.4, -2),
    n(E4, 200, 200, 'triangle', 0.4, -2),
    n(C4, 400, 420, 'triangle', 0.4, -3),
  ],
  'sfx.win': [
    n(C5, 0, 140, 'triangle', 0.4),
    n(E5, 140, 140, 'triangle', 0.4),
    n(G5, 280, 140, 'triangle', 0.4),
    n(C6, 420, 600, 'triangle', 0.4),
    n(G5, 420, 600, 'sine', 0.2),
  ],
  'sfx.lose': [n(E4, 0, 240, 'sine', 0.35), n(C4, 240, 420, 'sine', 0.35)],
  'sfx.ui.tap': [n(E5, 0, 30, 'sine', 0.12)],
  // Redesign G6: the main action (CTA) answers a little lower and longer than a plain tap.
  'sfx.ui.confirm': [n(C5, 0, 60, 'sine', 0.14), n(G5, 20, 40, 'sine', 0.06)],
};

/** Length of a sound in ms. */
export function soundMs(id: SfxId): number {
  return Math.max(...SOUNDS[id].map((x) => x.at + x.ms));
}

/** Fixed-seed generator for the noise (deterministic, no Math.random). */
function noise(seed: number): () => number {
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
export function synthesize(id: SfxId, sampleRate: number): Float32Array<ArrayBuffer> {
  const notes = SOUNDS[id];
  const out = new Float32Array(Math.ceil((soundMs(id) / 1000) * sampleRate));
  const rnd = noise(0x5eed);
  for (const x of notes) {
    const start = Math.floor((x.at / 1000) * sampleRate);
    const len = Math.floor((x.ms / 1000) * sampleRate);
    const attack = Math.max(1, Math.floor(0.005 * sampleRate));
    let phase = 0;
    for (let i = 0; i < len && start + i < out.length; i++) {
      const t = i / len;
      const env = Math.min(1, i / attack) * (1 - t) * (1 - t);
      const f = x.f * 2 ** (((x.glide ?? 0) * t) / 12);
      phase += f / sampleRate;
      out[start + i] = (out[start + i] ?? 0) + wave(x.wave, phase, rnd) * x.gain * env;
    }
  }
  return out;
}
