/**
 * The sound layer (#91): plain Web Audio (decision 1), buses master → {music, effects} with a limiter on master
 * (decision 8), at most 8 voices with hops dropped first, music ducked by 6 dB for 400 ms on the big moments, and the
 * animation mode applied (decision 7). The context is created and resumed on a user gesture (browser autoplay) and on
 * returning to the foreground (iOS suspends it in the background).
 */
import type { MotionMode } from '../motion/timing.ts';
import { TIMING } from '../motion/timing.ts';
import { DROPPABLE, DUCKING, STATE_CUES, type SfxId } from './ids.ts';
import { synthesize } from './synth.ts';

export const MAX_VOICES = 8;
/** −6 dB. */
export const DUCK_GAIN = 0.5;
export const DUCK_MS = 400;
/** Skip and voice stealing fade a sound out this fast (#91 decision 2). */
export const FADE_OUT_MS = 50;
/** Hop pitch steps through −2…+2 semitones by the hop's index, never by chance. */
const HOP_PITCH_CENTS = [-200, -100, 0, 100, 200] as const;

export interface SoundSettings {
  /** 0–100. */
  readonly music: number;
  readonly effects: number;
  readonly on: boolean;
  readonly vibration: boolean;
}

export const DEFAULT_SOUND: SoundSettings = { music: 50, effects: 80, on: true, vibration: true };

export interface PlayOptions {
  /** Index of a hop in its move, for the pitch step. */
  readonly index?: number;
  /** Stereo position −1…1 (left…right); none in «Менше руху». */
  readonly pan?: number;
}

interface Voice {
  readonly id: SfxId;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

export class AudioEngine {
  private readonly make: () => AudioContext | null;
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private effects: GainNode | null = null;
  private readonly buffers = new Map<SfxId, AudioBuffer>();
  private voices: Voice[] = [];
  private settings: SoundSettings = DEFAULT_SOUND;
  private mode: MotionMode = 'normal';
  private readonly vibrate: ((ms: number) => void) | null;

  constructor(make: () => AudioContext | null, vibrate: ((ms: number) => void) | null = null) {
    this.make = make;
    this.vibrate = vibrate;
  }

  /** On a user gesture or back in the foreground: creates the context once and resumes it. */
  unlock(): void {
    if (this.ctx === null) {
      try {
        this.ctx = this.make();
      } catch {
        // A browser at its context limit (or with audio disabled) throws: stay silent, retry on the next gesture.
        this.ctx = null;
      }
      if (this.ctx === null) return;
      const ctx = this.ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.1;
      limiter.connect(ctx.destination);
      this.music = ctx.createGain();
      this.effects = ctx.createGain();
      this.music.connect(limiter);
      this.effects.connect(limiter);
      this.applyVolumes();
    }
    // Safari can refuse to resume outside a gesture; the next gesture retries.
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined);
  }

  setSettings(s: SoundSettings): void {
    this.settings = s;
    this.applyVolumes();
  }

  setMode(mode: MotionMode): void {
    this.mode = mode;
  }

  /** Live voices, for tests and the debug overlay. */
  get playing(): readonly SfxId[] {
    return this.voices.map((v) => v.id);
  }

  /** A short buzz for direct feedback (a tap on the board), when the vibration switch is on. */
  haptic(ms: number): void {
    if (this.settings.vibration) this.vibrate?.(ms);
  }

  play(id: SfxId, opts: PlayOptions = {}): void {
    if ((id === 'sfx.timer.warn' || id === 'sfx.trade.in') && this.settings.vibration) {
      this.vibrate?.(40);
    }
    const ctx = this.ctx;
    const bus = this.effects;
    if (ctx === null || bus === null || ctx.state !== 'running') return;
    if (!this.settings.on || this.settings.effects === 0) return;
    if (this.mode === 'none' && !STATE_CUES.has(id)) return;
    if (this.voices.length >= MAX_VOICES) {
      const victim = this.voices.find((v) => DROPPABLE.has(v.id)) ?? this.voices[0];
      if (victim !== undefined) this.release(victim, FADE_OUT_MS);
    }
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(ctx, id);
    if (id === 'sfx.hop') {
      source.detune.value = HOP_PITCH_CENTS[(opts.index ?? 0) % HOP_PITCH_CENTS.length] ?? 0;
    }
    const gain = ctx.createGain();
    gain.gain.value = 1;
    let tail: AudioNode = gain;
    if (opts.pan !== undefined && this.mode !== 'reduced') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
      gain.connect(panner);
      tail = panner;
    }
    source.connect(gain);
    tail.connect(bus);
    const voice: Voice = { id, source, gain };
    this.voices.push(voice);
    source.onended = () => {
      this.voices = this.voices.filter((v) => v !== voice);
    };
    source.start();
    // «Швидкі»: the cue is cut with the pause factor and faded, never sped up (no pitch shift).
    if (this.mode === 'fast' && source.buffer !== null) {
      const end = ctx.currentTime + source.buffer.duration * TIMING.fast.k;
      gain.gain.setValueAtTime(1, Math.max(ctx.currentTime, end - FADE_OUT_MS / 1000));
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    }
    if (DUCKING.has(id)) this.duck(ctx);
  }

  /** Skip (#88): every sound fades out in 50 ms; the caller then plays the final-state cue. */
  stopAll(): void {
    for (const v of [...this.voices]) this.release(v, FADE_OUT_MS);
  }

  private release(v: Voice, fadeMs: number): void {
    this.voices = this.voices.filter((x) => x !== v);
    const ctx = this.ctx;
    if (ctx === null) return;
    const end = ctx.currentTime + fadeMs / 1000;
    v.gain.gain.setValueAtTime(v.gain.gain.value, ctx.currentTime);
    v.gain.gain.linearRampToValueAtTime(0, end);
    v.source.stop(end);
  }

  private duck(ctx: AudioContext): void {
    const music = this.music;
    if (music === null) return;
    const level = this.musicLevel();
    const now = ctx.currentTime;
    const p = music.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(level, now);
    p.linearRampToValueAtTime(level * DUCK_GAIN, now + 0.03);
    p.setValueAtTime(level * DUCK_GAIN, now + DUCK_MS / 1000);
    p.linearRampToValueAtTime(level, now + DUCK_MS / 1000 + 0.1);
  }

  private musicLevel(): number {
    return this.settings.on ? this.settings.music / 100 : 0;
  }

  private applyVolumes(): void {
    if (this.music !== null) this.music.gain.value = this.musicLevel();
    if (this.effects !== null) {
      this.effects.gain.value = this.settings.on ? this.settings.effects / 100 : 0;
    }
  }

  private buffer(ctx: AudioContext, id: SfxId): AudioBuffer {
    let b = this.buffers.get(id);
    if (b === undefined) {
      const samples = synthesize(id, ctx.sampleRate);
      b = ctx.createBuffer(1, Math.max(1, samples.length), ctx.sampleRate);
      b.copyToChannel(samples, 0);
      this.buffers.set(id, b);
    }
    return b;
  }
}

let engine: AudioEngine | null = null;

/** The page's sound engine (one per page). */
export function audio(): AudioEngine {
  if (engine !== null) return engine;
  engine = new AudioEngine(
    () =>
      typeof AudioContext === 'function' ? new AudioContext({ latencyHint: 'interactive' }) : null,
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
      ? (ms) => void navigator.vibrate(ms)
      : null,
  );
  return engine;
}

/**
 * Page wiring (#91 decision 7): the context starts on the first gesture (autoplay rules) and resumes when the page
 * comes back to the foreground; a main button press clicks quietly. Returns the cleanup.
 */
export function installAudio(doc: Document, engine: AudioEngine = audio()): () => void {
  const unlock = (): void => engine.unlock();
  const visible = (): void => {
    if (doc.visibilityState === 'visible') engine.unlock();
  };
  const tap = (e: Event): void => {
    const target = e.target;
    if (target instanceof Element && target.closest('button.primary') !== null) {
      engine.play('sfx.ui.tap');
    }
  };
  doc.addEventListener('pointerdown', unlock, true);
  doc.addEventListener('keydown', unlock, true);
  doc.addEventListener('visibilitychange', visible);
  doc.addEventListener('click', tap, true);
  return () => {
    doc.removeEventListener('pointerdown', unlock, true);
    doc.removeEventListener('keydown', unlock, true);
    doc.removeEventListener('visibilitychange', visible);
    doc.removeEventListener('click', tap, true);
  };
}
