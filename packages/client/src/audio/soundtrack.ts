/**
 * Plays a skin's soundtrack (spec §25 З580): schedules the pieces, the rests between them and the sounds of nature a
 * few seconds ahead on the audio clock. Loaded only once music is to be heard (engine.ts), so it costs nothing before.
 *
 * It knows nothing of the page: engine.ts starts it, calls `advance` and stops it. The preview render
 * (scripts/soundtrack-preview.ts) runs the same class on an OfflineAudioContext.
 */
import { noise } from './synth.ts';
import type { NatureSound, Pass, Piece, Score, Voice } from './score/types.ts';

/** Where the soundtrack is: the piece of the endless programme and its next bar. Kept over a pause. */
export interface Cursor {
  readonly piece: number;
  readonly bar: number;
}
export const START: Cursor = { piece: 0, bar: 0 };

/** Nature alone before the first piece, and again after each one: longer as the evening goes on (seconds). */
export const LEAD_IN_S = 3;
export const REST_S = [30, 40, 50, 60] as const;
export const FADE_IN_S = 2.5;
export const FADE_OUT_S = 0.8;
/**
 * The soundtrack's own level on the music bus: with «Музика і море» at 50 % it lies near −31 LUFS, some 6 dB under the
 * whole match (−25 LUFS, sound audit r1) and far under the cues.
 */
export const LEVEL = 0.55;
/** The game speaks: the soundtrack steps back by 12 dB for this long, then returns slowly. */
export const HUSH_GAIN = 0.25;
export const HUSH_S = 1.4;

/** Strings and bars are rendered once per three semitones and played a little faster or slower between. */
const ZONE = 3;
const VOICE_RATE = 24_000;
const NATURE_RATE = 16_000;
/** The wind has nothing above 2 kHz: a third of the samples to make on a weak phone. */
const BED_RATE = 8_000;
/**
 * What was rendered once for a score (and the room, per sample rate) is kept: a player who comes back to the tab in the
 * middle of a match must not wait for it again. Only the last score's: 4–6 MB each, and five fields tried in one
 * evening held them all (З710).
 */
let rendered: { readonly score: Score; readonly buffers: Map<string, AudioBuffer> } | null = null;
const rooms = new Map<number, AudioBuffer>();
/** How much goes to the room: wet level of the reverb. */
const ROOM = 0.32;

const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** `A4` → 69 (MIDI). Naturals only: the soundtracks keep to the white keys (see score/README.md). */
export function pitch(name: string): number {
  const step = STEPS[name.charAt(0)];
  const octave = Number(name.slice(1));
  if (step === undefined || !Number.isInteger(octave) || name.length !== 2)
    throw new Error(`not a note: ${name}`);
  return 12 * (octave + 1) + step;
}

export interface TuneNote {
  readonly at: number;
  readonly beats: number;
  /** null = a rest. */
  readonly midi: number | null;
}

/** `A4:1.5 -:1 | …` → notes with their start in beats. */
export function parseTune(tune: string): readonly TuneNote[] {
  let at = 0;
  const notes: TuneNote[] = [];
  for (const word of tune.split(/[\s|]+/)) {
    if (word === '') continue;
    const [name = '', length = ''] = word.split(':');
    const beats = Number(length);
    if (!(beats > 0)) throw new Error(`no length: ${word}`);
    notes.push({ at, beats, midi: name === '-' ? null : pitch(name) });
    at += beats;
  }
  return notes;
}

const words = (s: string): string[] => s.split(/[\s|]+/).filter((w) => w !== '');
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

interface Bar {
  readonly chord: readonly number[];
  readonly figure: readonly string[];
  readonly pass: Pass;
  /** Start in beats within its section. */
  readonly tune: readonly TuneNote[];
  readonly first: boolean;
}

/** A piece in one of its arrangements as a flat list of bars. */
export function barsOf(score: Score, piece: Piece, form: number): readonly Bar[] {
  const bars: Bar[] = [];
  for (const pass of piece.forms[form % piece.forms.length] ?? []) {
    const section = piece.sections[pass.section];
    if (section === undefined) throw new Error(`${piece.name}: no section ${pass.section}`);
    const tune = parseTune(section.tune);
    const figure = words(piece.figures[pass.figure] ?? '');
    words(section.chords).forEach((name, i) => {
      const chord = score.chords[name];
      if (chord === undefined) throw new Error(`${piece.name}: no chord ${name}`);
      const from = i * piece.beats;
      bars.push({
        chord: words(chord).map(pitch),
        figure,
        pass,
        tune: tune
          .filter((x) => x.at >= from && x.at < from + piece.beats)
          .map((x) => ({ ...x, at: x.at - from })),
        first: i === 0,
      });
    });
  }
  return bars;
}

/** Karplus–Strong string: a burst of soft noise that circles in a tuned, slowly dulling loop. */
export function stringSamples(
  f: number,
  voice: Extract<Voice, { kind: 'string' }>,
  rate: number,
): Float32Array<ArrayBuffer> {
  const damp = 0.5 - 0.42 * voice.bright;
  const period = rate / f;
  const whole = Math.max(2, Math.floor(period - damp - 0.1));
  const rest = period - damp - whole;
  // First-order all-pass for the part of the period shorter than one sample.
  const tune = (1 - rest) / (1 + rest);
  const seconds = voice.decay * Math.min(1.5, Math.max(0.45, (220 / f) ** 0.5));
  const keep = 10 ** ((-3 * period) / (rate * seconds));
  const loop = new Float32Array(whole);
  const rnd = noise(0x5721);
  const soft = 0.25 + 0.6 * voice.bright;
  let y = 0;
  for (let i = 0; i < whole; i++) loop[i] = y += soft * (rnd() - y);
  // Plucked a seventh of the way along the string: takes the matching harmonics out, as a finger does.
  const pick = Math.max(1, Math.floor(whole / 7));
  const burst = loop.map((v, i) => v - (loop[(i + whole - pick) % whole] ?? 0));
  const mean = burst.reduce((a, b) => a + b, 0) / whole;
  for (let i = 0; i < whole; i++) loop[i] = (burst[i] ?? 0) - mean;

  const out = new Float32Array(Math.ceil(Math.min(3.2, seconds) * rate));
  let before = 0;
  let passIn = 0;
  let passOut = 0;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i % whole;
    const v = loop[at] ?? 0;
    const dull = keep * ((1 - damp) * v + damp * before);
    before = v;
    passOut = tune * (dull - passOut) + passIn;
    passIn = dull;
    loop[at] = passOut;
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  return shape(out, peak, rate, 0.002);
}

/** A struck bar: a few decaying partials. */
export function barSamples(
  f: number,
  voice: Extract<Voice, { kind: 'bar' }>,
  rate: number,
): Float32Array<ArrayBuffer> {
  const scale = Math.min(1.4, Math.max(0.5, (440 / f) ** 0.5));
  const longest = Math.max(...voice.partials.map(([, , s]) => s)) * scale;
  const out = new Float32Array(Math.ceil(longest * rate));
  for (const [ratio, level, seconds] of voice.partials) {
    if (f * ratio > rate * 0.45) continue;
    const w = (2 * Math.PI * f * ratio) / rate;
    const fall = 10 ** (-3 / (seconds * scale * rate));
    let env = level;
    for (let i = 0; i < out.length; i++) {
      out[i] = (out[i] ?? 0) + env * Math.sin(w * i);
      env *= fall;
    }
  }
  return shape(out, 0, rate, 0.004);
}

/** Peak to 1, a soft start and an end without a click. */
function shape(
  out: Float32Array<ArrayBuffer>,
  known: number,
  rate: number,
  attack: number,
): Float32Array<ArrayBuffer> {
  let peak = known;
  if (peak === 0) for (const v of out) peak = Math.max(peak, Math.abs(v));
  const up = Math.ceil(attack * rate);
  const down = Math.ceil(0.08 * rate);
  for (let i = 0; i < out.length; i++) {
    const edge = Math.min(1, i / up, (out.length - 1 - i) / down);
    out[i] = ((out[i] ?? 0) / (peak || 1)) * edge;
  }
  return out;
}

/** A small wooden room, both ears apart: 1.5 s of noise that dies away and dulls. */
function room(ctx: BaseAudioContext): AudioBuffer {
  const known = rooms.get(ctx.sampleRate);
  if (known !== undefined) return known;
  const len = Math.ceil(1.5 * ctx.sampleRate);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (const channel of [0, 1]) {
    const rnd = noise(0x700 + channel);
    const out = new Float32Array(len);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      y += (0.5 - 0.42 * t) * (rnd() - y);
      out[i] = y * (1 - t) ** 2 * 10 ** (-1.6 * t) * Math.min(1, i / (0.012 * ctx.sampleRate));
    }
    b.copyToChannel(out, channel);
  }
  rooms.set(ctx.sampleRate, b);
  return b;
}

type Role = 'accompaniment' | 'first' | 'second';

interface Watch {
  readonly key: string;
  readonly sound: NatureSound;
  next: number;
}

export class Soundtrack {
  private readonly ctx: BaseAudioContext;
  private readonly score: Score;
  /** Everything of the soundtrack: its fades, and the hush under the game's cues. */
  private readonly fader: GainNode;
  private readonly hushed: GainNode;
  private readonly dry: GainNode;
  private readonly live = new Set<AudioScheduledSourceNode>();
  private readonly buffers: Map<string, AudioBuffer>;
  private readonly waves = new Map<Role, PeriodicWave>();
  private readonly rnd: () => number;
  private readonly nature: Watch[];
  /** The next bar to schedule. */
  private at: Cursor;
  private readonly from: Cursor;
  /** The bars scheduled last, with their start times. */
  private starts: { readonly time: number; readonly at: Cursor }[] = [];
  /** When the next bar starts (context seconds). */
  private nextBar: number;
  private bars: readonly Bar[] = [];
  private barsOfPiece = -1;
  private hushEnd = 0;
  /** When it began to fade in (context seconds). */
  private readonly born: number;

  constructor(ctx: BaseAudioContext, out: AudioNode, score: Score, from: Cursor = START) {
    this.ctx = ctx;
    this.score = score;
    if (rendered?.score !== score) rendered = { score, buffers: new Map<string, AudioBuffer>() };
    this.buffers = rendered.buffers;
    this.at = from;
    this.from = from;
    this.rnd = noise(0x1507 + from.piece * 97 + from.bar);
    const now = ctx.currentTime;
    this.born = now;
    this.nextBar = now + LEAD_IN_S;
    this.fader = ctx.createGain();
    this.fader.gain.setValueAtTime(0, now);
    this.fader.gain.linearRampToValueAtTime(LEVEL, now + FADE_IN_S);
    this.hushed = ctx.createGain();
    this.dry = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = ROOM;
    const reverb = ctx.createConvolver();
    reverb.buffer = room(ctx);
    this.dry.connect(this.hushed);
    this.dry.connect(reverb);
    reverb.connect(wet);
    wet.connect(this.hushed);
    this.hushed.connect(this.fader);
    this.fader.connect(out);

    const bed = ctx.createBufferSource();
    bed.buffer = this.samples('bed', BED_RATE, score.bed.make);
    bed.loop = true;
    const bedGain = ctx.createGain();
    bedGain.gain.value = score.bed.gain;
    bed.connect(bedGain);
    bedGain.connect(this.hushed);
    this.start(bed, now);
    this.nature = score.nature.map((sound, i) => ({
      key: `nature ${i}`,
      sound,
      next: now + 2 + 4 * i + this.unit() * sound.every[0],
    }));
  }

  /** The place to go on from after a pause: the bar heard now, or the next piece in a rest. */
  get cursor(): Cursor {
    const now = this.ctx.currentTime;
    return this.starts.findLast((s) => s.time <= now)?.at ?? this.from;
  }

  /** Schedules everything that starts before `until`. Late (a frozen page): it goes on from now, nothing piles up. */
  advance(until: number): void {
    const now = this.ctx.currentTime;
    if (this.nextBar < now) this.nextBar = now + 0.1;
    while (this.nextBar < until) this.bar();
    for (const w of this.nature) {
      if (w.next < now) w.next = now + 0.5;
      while (w.next < until) this.call(w);
    }
  }

  /** «Твій хід», the countdown: the soundtrack makes room at once and comes back slowly. */
  hush(): void {
    const now = this.ctx.currentTime;
    const p = this.hushed.gain;
    if (now >= this.hushEnd) {
      p.cancelScheduledValues(now);
      p.setValueAtTime(1, now);
      p.linearRampToValueAtTime(HUSH_GAIN, now + 0.04);
    } else {
      // Another tick of a countdown: drop the way back and stay down. The level is reckoned, not read from the
      // param: Firefox gives the last value set there, not the one of the running ramp.
      const back = Math.max(0, 1 - (this.hushEnd - now) / HUSH_S);
      const level = HUSH_GAIN + (1 - HUSH_GAIN) * back;
      p.cancelScheduledValues(now);
      p.setValueAtTime(level, now);
      p.linearRampToValueAtTime(HUSH_GAIN, now + 0.04);
    }
    p.setValueAtTime(HUSH_GAIN, now + HUSH_S);
    p.linearRampToValueAtTime(1, now + 2 * HUSH_S);
    this.hushEnd = now + 2 * HUSH_S;
  }

  /** Fades out and ends every sound; the object is done after this. */
  stop(): void {
    const now = this.ctx.currentTime;
    const p = this.fader.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(LEVEL * Math.min(1, (now - this.born) / FADE_IN_S), now);
    p.linearRampToValueAtTime(0, now + FADE_OUT_S);
    // What was scheduled for later than the fade never starts.
    for (const s of this.live) s.stop(now + FADE_OUT_S);
    this.live.clear();
    // The reverb would run on in silence until collected.
    setTimeout(() => this.fader.disconnect(), FADE_OUT_S * 1000 + 200);
  }

  private unit(): number {
    return (this.rnd() + 1) / 2;
  }

  /** The buffer `key` of this score, rendered on first use. */
  private samples(
    key: string,
    rate: number,
    make: (rate: number) => Float32Array<ArrayBuffer>,
  ): AudioBuffer {
    let b = this.buffers.get(key);
    if (b === undefined) {
      const data = make(rate);
      b = this.ctx.createBuffer(1, data.length, rate);
      b.copyToChannel(data, 0);
      this.buffers.set(key, b);
    }
    return b;
  }

  private start(s: AudioScheduledSourceNode, at: number, end?: number): void {
    this.live.add(s);
    s.onended = () => {
      this.live.delete(s);
      s.disconnect();
    };
    s.start(at);
    if (end !== undefined) s.stop(end);
  }

  private bar(): void {
    const { pieces } = this.score;
    const piece = pieces[this.at.piece % pieces.length];
    if (piece === undefined) throw new Error('a soundtrack without pieces');
    if (this.barsOfPiece !== this.at.piece) {
      this.bars = barsOf(this.score, piece, Math.floor(this.at.piece / pieces.length));
      this.barsOfPiece = this.at.piece;
    }
    const t = this.nextBar;
    const now = this.ctx.currentTime;
    const heard = this.starts.findLastIndex((s) => s.time <= now);
    if (heard > 0) this.starts.splice(0, heard);
    const bar = this.bars[this.at.bar];
    if (bar === undefined) {
      this.close(this.bars.at(-1), t);
      const rest = REST_S[Math.min(this.at.piece, REST_S.length - 1)] ?? 60;
      this.at = { piece: this.at.piece + 1, bar: 0 };
      this.starts.push({ time: t, at: this.at });
      this.nextBar = t + rest;
      return;
    }
    this.starts.push({ time: t, at: this.at });
    const length = piece.beat * piece.beats;
    const step = length / bar.figure.length;
    const under = bar.pass.lead === null ? 1 : 0.8;
    bar.figure.forEach((word, i) => {
      const midi = word === '-' ? undefined : bar.chord[Number(word)];
      if (midi === undefined) return;
      const accent = i === 0 ? 1 : 0.72;
      this.note('accompaniment', midi, t + i * step + this.jitter(), under * accent * this.touch());
    });
    if (bar.pass.pad) {
      for (const midi of bar.chord.slice(1, 4)) this.hold(midi, t, length);
    }
    const { lead } = bar.pass;
    if (lead !== null) {
      for (const n of bar.tune) {
        if (n.midi === null) continue;
        const at = t + n.at * piece.beat + this.jitter();
        this.note(lead, n.midi, at, this.touch(), n.beats * piece.beat);
      }
    }
    this.at = { piece: this.at.piece, bar: this.at.bar + 1 };
    this.nextBar = t + length;
  }

  /** The end of a piece: its last chord once more, from the bass up, left to ring. */
  private close(last: Bar | undefined, t: number): void {
    last?.chord.forEach((midi, i) => this.note('accompaniment', midi, t + 0.05 + i * 0.09, 0.75));
  }

  /** A hand is never exact: up to 24 ms late, up to 15 % softer or louder. */
  private jitter(): number {
    return 0.012 * (1 + this.rnd());
  }

  private touch(): number {
    return 1 + 0.15 * this.rnd();
  }

  private note(role: Role, midi: number, at: number, level: number, seconds = 1): void {
    const voice = this.score[role];
    if (voice.kind === 'pipe') this.blow(role, voice, midi, at, level, seconds);
    else if (voice.kind !== 'pad') this.strike(role, voice, midi, at, level);
  }

  private strike(
    role: Role,
    voice: Extract<Voice, { kind: 'string' | 'bar' }>,
    midi: number,
    at: number,
    level: number,
  ): void {
    const zone = Math.round(midi / ZONE) * ZONE;
    const buffer = this.samples(`${role} ${zone}`, VOICE_RATE, (rate) =>
      voice.kind === 'string'
        ? stringSamples(hz(zone), voice, rate)
        : barSamples(hz(zone), voice, rate),
    );
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = 2 ** ((midi - zone) / 12);
    const g = this.ctx.createGain();
    g.gain.value = voice.gain * level;
    s.connect(g);
    g.connect(this.dry);
    this.start(s, at);
  }

  private blow(
    role: Role,
    voice: Extract<Voice, { kind: 'pipe' }>,
    midi: number,
    at: number,
    level: number,
    seconds: number,
  ): void {
    const { ctx } = this;
    let wave = this.waves.get(role);
    if (wave === undefined) {
      const sines = new Float32Array([0, ...voice.harmonics]);
      wave = ctx.createPeriodicWave(new Float32Array(sines.length), sines);
      this.waves.set(role, wave);
    }
    const end = at + seconds;
    const release = 0.18;
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.value = hz(midi);
    // A pipe slides up into the note and starts to tremble only once it is held.
    o.detune.setValueAtTime(-30, at);
    o.detune.linearRampToValueAtTime(0, at + 0.07);
    const tremble = ctx.createOscillator();
    tremble.frequency.value = 4.8;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.setValueAtTime(0, at + 0.3);
    depth.gain.linearRampToValueAtTime(11, at + 1);
    tremble.connect(depth);
    depth.connect(o.detune);
    const g = ctx.createGain();
    const peak = voice.gain * level;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.09);
    g.gain.linearRampToValueAtTime(peak * 0.75, Math.max(at + 0.1, end - 0.02));
    g.gain.linearRampToValueAtTime(0, end + release);
    o.connect(g);
    g.connect(this.dry);
    this.start(o, at, end + release);
    this.start(tremble, at, end + release);
  }

  private hold(midi: number, at: number, seconds: number): void {
    const { ctx } = this;
    const voice = this.score.pad;
    if (voice.kind !== 'pad') return;
    const release = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(voice.gain, at + Math.min(1.1, seconds * 0.6));
    g.gain.setValueAtTime(voice.gain, at + seconds);
    g.gain.linearRampToValueAtTime(0, at + seconds + release);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = voice.cutoff;
    lp.connect(g);
    g.connect(this.dry);
    for (const cents of [-4, 4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(midi);
      o.detune.value = cents;
      o.connect(lp);
      this.start(o, at, at + seconds + release);
    }
  }

  private call(w: Watch): void {
    const { sound } = w;
    const buffer = this.samples(w.key, NATURE_RATE, sound.make);
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    const rate = sound.rates[Math.floor(this.unit() * sound.rates.length)] ?? 1;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    // Near or far, left or right.
    g.gain.value = sound.gain * (0.45 + 0.55 * this.unit());
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = 0.8 * this.rnd();
    s.connect(g);
    g.connect(pan);
    pan.connect(this.dry);
    this.start(s, w.next);
    const [low, high] = sound.every;
    w.next += buffer.duration / rate + low + (high - low) * this.unit();
  }
}
