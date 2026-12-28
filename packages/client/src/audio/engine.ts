/**
 * The sound layer (#91): plain Web Audio (decision 1), buses master → {music, effects} with a limiter on master
 * (decision 8), at most 8 voices with hops dropped first, music ducked by 6 dB for 400 ms on the big moments, and the
 * animation mode applied (decision 7). The context is created and resumed on a user gesture (browser autoplay) and on
 * returning to the foreground (iOS suspends it in the background).
 */
import type { MotionMode } from '../motion/timing.ts';
import { TIMING } from '../motion/timing.ts';
import { DROPPABLE, DUCKING, HUSHING, isStateCue, type AnySfxId } from './ids.ts';
import type { Cursor, Soundtrack } from './soundtrack.ts';
import { synthesize } from './synth.ts';

export const MAX_VOICES = 8;
/** −6 dB. */
export const DUCK_GAIN = 0.5;
export const DUCK_MS = 400;
/** Skip and voice stealing fade a sound out this fast (#91 decision 2). */
export const FADE_OUT_MS = 50;
/** Hop pitch steps through −2…+2 semitones by the hop's index, never by chance. */
const HOP_PITCH_CENTS = [-200, -100, 0, 100, 200] as const;
/**
 * The sea under a match (island plan I-M8) on the music bus, faded in and out: its loudness (RMS about 0.13 at full
 * scale) times this sits some 24 dB under the effects' peaks at equal music and effects volumes.
 */
export const SEA_GAIN = 0.25;
export const SEA_FADE_MS = 1500;
/** Sound audit M3 (D317): the same coin or bid cue started this close to the last one is the same moment, played once. */
export const NO_STACK_MS = 40;
const NO_STACK: ReadonlySet<AnySfxId> = new Set<AnySfxId>([
  'sfx.auction.bid',
  'sfx.coins.small',
  'sfx.coins.big',
  'sfx.island.coins.in',
  'sfx.island.coins.out',
]);
/**
 * Sound audit r2 M3, L3 (D397): a coin cue that starts within this many ms after one of these is moved to that time
 * after it, so it is not lost under a landing (14 dB louder) or under the other way of money in the same moment.
 */
export const AFTER_MS: Partial<Record<AnySfxId, readonly (readonly [AnySfxId, number])[]>> = {
  'sfx.island.coins.out': [
    ['sfx.island.land', 90],
    ['sfx.island.coins.in', 150],
  ],
  'sfx.island.coins.in': [['sfx.island.coins.out', 150]],
};
const AFTER_OF: ReadonlySet<AnySfxId> = new Set<AnySfxId>([
  'sfx.island.land',
  'sfx.island.coins.in',
  'sfx.island.coins.out',
]);
/** Sound audit M2/L1 (D317): others' motion cues (their dice, hops, landing) sit 6 dB under the viewer's own. */
export const OTHERS_GAIN = 0.5;
/**
 * Sound audit M2/M7: the dice and the landing, heard some 220 times a match, change colour from roll to roll in a
 * fixed cycle (cents), never by chance.
 */
const VARIANT_CENTS = [0, -120, 90, -60] as const;
const VARIED: ReadonlySet<AnySfxId> = new Set<AnySfxId>(['sfx.dice', 'sfx.island.land']);

export interface SoundSettings {
  /** 0–100. */
  readonly music: number;
  readonly effects: number;
  readonly on: boolean;
  readonly vibration: boolean;
}

/** Starts a skin's soundtrack on a bus (its code and notes load on the first call), going on from `from`. */
export type SoundtrackLoader = (
  skin: string,
) => Promise<(ctx: BaseAudioContext, out: AudioNode, from?: Cursor) => Soundtrack>;
/** The soundtrack is scheduled this far ahead, so a busy main thread does not break it, and topped up this often. */
export const SOUNDTRACK_AHEAD_S = 4;
export const SOUNDTRACK_TICK_MS = 1000;
/**
 * A soundtrack that did not load (a dropped connection) is asked for again no sooner than this. WebKit and Firefox
 * before 155 remember a failed module (app/retryImport.ts): there the music comes with the next page load.
 */
export const SOUNDTRACK_RETRY_MS = 30_000;

type Vibrate = (pattern: number | readonly number[]) => void;

/** Cues that also buzz (audit game feel H6): a warning and an incoming offer 40 ms, the win a short «ta-da». */
export const SFX_HAPTICS: Partial<Record<AnySfxId, number | readonly number[]>> = {
  'sfx.timer.warn': 40,
  'sfx.island.timer.last': 40,
  'sfx.trade.in': 40,
  'sfx.win': [30, 60, 30],
};

/** Money of the viewer's own (redesign G1): a purchase or a won auction 20 ms, rent the viewer pays 30 ms. */
export const BUY_HAPTIC_MS = 20;
export const RENT_HAPTIC_MS = 30;

/** Taps (redesign G6): the main action (CTA) 10 ms, any other control 5 ms. */
export const TAP_HAPTIC_MS = 5;
export const CONFIRM_HAPTIC_MS = 10;

export const DEFAULT_SOUND: SoundSettings = { music: 50, effects: 80, on: true, vibration: true };

export interface PlayOptions {
  /** Index of a hop in its move, for the pitch step. */
  readonly index?: number;
  /** Stereo position −1…1 (left…right); none in «Менше руху». */
  readonly pan?: number;
  /** Another player's motion (dice, hops, landing): played OTHERS_GAIN quieter (sound audit M2, D317). */
  readonly others?: boolean;
}

interface Voice {
  readonly id: AnySfxId;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

export class AudioEngine {
  private readonly make: () => AudioContext | null;
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private effects: GainNode | null = null;
  private readonly buffers = new Map<AnySfxId, AudioBuffer>();
  /** The sea: wanted by the match, and playing once the context runs. */
  private seaWanted = false;
  private sea: { readonly source: AudioBufferSourceNode; readonly gain: GainNode } | null = null;
  private voices: Voice[] = [];
  /** When each no-stack cue last started (context time, s). */
  private readonly lastStart = new Map<AnySfxId, number>();
  /** When the last duck of the music bus ends (context seconds); 0 with none. */
  private duckEnd = 0;
  /** The music level applyVolumes last set. */
  private musicSet = -1;
  /** When the cues of AFTER_OF were last scheduled to start (context seconds). */
  private readonly startsAt = new Map<AnySfxId, number>();
  /** Plays of each varied cue, for its colour cycle. */
  private readonly variant = new Map<AnySfxId, number>();
  private settings: SoundSettings = DEFAULT_SOUND;
  private mode: MotionMode = 'normal';
  private readonly vibrate: Vibrate | null;

  /** The skin whose soundtrack the page wants now; null = none (a hidden page). */
  private skin: string | null = null;
  private readonly loader: SoundtrackLoader | null;
  private track: {
    readonly skin: string;
    readonly player: Soundtrack;
    readonly timer: ReturnType<typeof setInterval>;
  } | null = null;
  /** The skin being loaded, and when a failed load may be tried again. */
  private loading: string | null = null;
  private retryAt = 0;
  /** Where each skin's soundtrack stopped, so it goes on from there. */
  private readonly cursors = new Map<string, Cursor>();

  constructor(
    make: () => AudioContext | null,
    vibrate: Vibrate | null = null,
    loader: SoundtrackLoader | null = null,
  ) {
    this.make = make;
    this.vibrate = vibrate;
    this.loader = loader;
  }

  /**
   * On a user gesture or back in the foreground: creates the context once and resumes it from any state but
   * `running` (sound audit H4, D315). iOS leaves a context `interrupted` after a call, Siri or the app switcher, and
   * WebKit lets `resume()` start audio only inside a gesture that counts as user activation (`touchend`, `pointerup`,
   * `click`, `keydown`; a touch `pointerdown` does not), so every one of them calls this. A context that closed or
   * refused to resume is dropped and made anew on the next gesture.
   */
  unlock(): void {
    if (this.ctx !== null && this.ctx.state === 'closed') this.drop();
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
      this.music = ctx.createGain();
      this.effects = ctx.createGain();
      this.music.connect(limiter);
      this.effects.connect(limiter);
      // Sound audit M6 (D317): the limiter's own make-up gain (+3,5 dB) is kept on purpose: with others' motion 6 dB
      // under and no stacked bids the mix peaks near −2 dBFS before it, and taking it back would leave the game
      // 3,5 dB quieter on a phone speaker.
      limiter.connect(ctx.destination);
      this.applyVolumes();
      this.applySea();
      // The system may stop and resume the context by itself (a call on iOS).
      ctx.onstatechange = () => {
        if (this.ctx === ctx) this.applySoundtrack();
      };
    }
    const ctx = this.ctx;
    if (ctx.state === 'running') {
      this.applySoundtrack();
      return;
    }
    // After an interruption iOS may restart the output only once a source plays inside the gesture: a one-sample
    // silent buffer does it. (A first unlock from `suspended` needs only resume() in the gesture.)
    if ((ctx.state as string) === 'interrupted') this.nudge(ctx);
    ctx.resume().then(
      () => this.applySoundtrack(),
      () => {
        // Outside a gesture Safari may refuse; a context that cannot come back is replaced on the next gesture.
        // A call refused while another one already started the sound leaves it `running`: keep that context.
        const state = ctx.state as string;
        if (this.ctx === ctx && (state === 'closed' || state === 'interrupted')) this.drop();
      },
    );
  }

  private nudge(ctx: AudioContext): void {
    try {
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      silent.connect(ctx.destination);
      silent.start();
    } catch {
      // Not every context accepts a source before it runs; resume() is what matters.
    }
  }

  /** Forget a dead context and its graph (voices and the sea go with it; the sea restarts if still wanted). */
  private drop(): void {
    this.stopSoundtrack();
    const ctx = this.ctx;
    this.ctx = null;
    this.music = null;
    this.effects = null;
    this.voices = [];
    this.sea = null;
    this.buffers.clear();
    this.lastStart.clear();
    this.startsAt.clear();
    this.duckEnd = 0;
    if (ctx !== null && ctx.state !== 'closed') ctx.close().catch(() => undefined);
  }

  setSettings(s: SoundSettings): void {
    this.settings = s;
    this.applyVolumes();
  }

  setMode(mode: MotionMode): void {
    this.mode = mode;
  }

  /** Live voices, for tests and the debug overlay. */
  get playing(): readonly AnySfxId[] {
    return this.voices.map((v) => v.id);
  }

  /** A short buzz (or a pattern) for direct feedback, when the vibration switch is on. */
  haptic(pattern: number | readonly number[]): void {
    if (this.settings.vibration) this.vibrate?.(pattern);
  }

  play(id: AnySfxId, opts: PlayOptions = {}): void {
    const buzz = SFX_HAPTICS[id];
    if (buzz !== undefined) this.haptic(buzz);
    const ctx = this.ctx;
    const bus = this.effects;
    if (ctx === null || bus === null || ctx.state !== 'running') return;
    if (!this.settings.on || this.settings.effects === 0) return;
    if (this.mode === 'none' && !isStateCue(id)) return;
    if (NO_STACK.has(id)) {
      const last = this.lastStart.get(id);
      if (last !== undefined && ctx.currentTime - last < NO_STACK_MS / 1000) return;
      this.lastStart.set(id, ctx.currentTime);
    }
    if (this.voices.length >= MAX_VOICES) {
      const victim = this.voices.find((v) => DROPPABLE.has(v.id)) ?? this.voices[0];
      if (victim !== undefined) this.release(victim, FADE_OUT_MS);
    }
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(ctx, id);
    if (id === 'sfx.hop') {
      source.detune.value = HOP_PITCH_CENTS[(opts.index ?? 0) % HOP_PITCH_CENTS.length] ?? 0;
    } else if (VARIED.has(id)) {
      const k = this.variant.get(id) ?? 0;
      this.variant.set(id, k + 1);
      source.detune.value = VARIANT_CENTS[k % VARIANT_CENTS.length] ?? 0;
    }
    const level = opts.others === true ? OTHERS_GAIN : 1;
    const gain = ctx.createGain();
    gain.gain.value = level;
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
    const delay = this.delayOf(id, ctx.currentTime);
    if (AFTER_OF.has(id)) this.startsAt.set(id, ctx.currentTime + delay);
    if (delay > 0) source.start(ctx.currentTime + delay);
    else source.start();
    // «Швидкі»: a motion cue is cut with the pause factor and faded, never sped up (no pitch shift). A state cue runs to
    // its end (sound audit M8, D319): cut at 40 %, the win, a full group or level 3 lost their final note.
    if (this.mode === 'fast' && source.buffer !== null && !isStateCue(id)) {
      const end = ctx.currentTime + source.buffer.duration * TIMING.fast.k;
      gain.gain.setValueAtTime(level, Math.max(ctx.currentTime, end - FADE_OUT_MS / 1000));
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    }
    if ((DUCKING as ReadonlySet<string>).has(id)) this.duck(ctx);
    if (HUSHING.has(id)) this.track?.player.hush();
  }

  /**
   * Island plan I-M8: the sea plays quietly on the music bus while `on` (a match on screen, the tab shown). It starts
   * once the context exists; the music volume and the sound switch apply to it; a skip does not stop it.
   */
  setSea(on: boolean): void {
    this.seaWanted = on;
    this.applySea();
  }

  /** The sea is playing (tests, debug). */
  get seaPlaying(): boolean {
    return this.sea !== null;
  }

  private applySea(): void {
    const ctx = this.ctx;
    const bus = this.music;
    if (ctx === null || bus === null) return;
    const now = ctx.currentTime;
    if (!this.seaWanted) {
      const sea = this.sea;
      if (sea === null) return;
      this.sea = null;
      // Drop the fade-in still scheduled, or the gain climbs back up before it falls.
      sea.gain.gain.cancelScheduledValues(now);
      sea.gain.gain.setValueAtTime(sea.gain.gain.value, now);
      sea.gain.gain.linearRampToValueAtTime(0, now + SEA_FADE_MS / 1000);
      sea.source.stop(now + SEA_FADE_MS / 1000);
      return;
    }
    if (this.sea !== null) return;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(ctx, 'sfx.island.sea');
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(SEA_GAIN, now + SEA_FADE_MS / 1000);
    source.connect(gain);
    gain.connect(bus);
    source.start();
    this.sea = { source, gain };
  }

  /**
   * Spec §25 З580: the soundtrack of `skin` on the music bus, or none. It loads and plays only while it can be heard:
   * the context runs, the sound is on and «Музика і море» is above 0. A pause keeps its place.
   */
  setSoundtrack(skin: string | null): void {
    this.skin = skin;
    this.applySoundtrack();
  }

  /** The skin whose soundtrack plays now (tests, debug). */
  get soundtrackPlaying(): string | null {
    return this.track?.skin ?? null;
  }

  private applySoundtrack(): void {
    if (this.loader === null) return;
    const wanted = this.ctx?.state === 'running' && this.musicLevel() > 0 ? this.skin : null;
    if (this.track !== null && this.track.skin !== wanted) this.stopSoundtrack();
    if (wanted === null || this.track !== null || this.loading === wanted) return;
    if (Date.now() < this.retryAt) return;
    this.loading = wanted;
    this.loader(wanted).then(
      (play) => {
        if (this.loading !== wanted) return;
        this.loading = null;
        const ctx = this.ctx;
        const bus = this.music;
        // Not wanted any more, or the context went meanwhile: whoever brings it back asks again.
        if (this.track !== null || ctx === null || bus === null || ctx.state !== 'running') return;
        if (this.skin !== wanted || this.musicLevel() === 0) return;
        let player: Soundtrack | null = null;
        try {
          player = play(ctx, bus, this.cursors.get(wanted));
          const started = player;
          const top = (): void => started.advance(ctx.currentTime + SOUNDTRACK_AHEAD_S);
          top();
          this.track = { skin: wanted, player, timer: setInterval(top, SOUNDTRACK_TICK_MS) };
        } catch {
          // A browser that lacks a node or refuses a buffer: no music, and nothing half started left behind.
          player?.stop();
          this.retryAt = Date.now() + SOUNDTRACK_RETRY_MS;
        }
      },
      () => {
        // The game stays without music; the next gesture or screen after the wait tries again.
        if (this.loading === wanted) this.loading = null;
        this.retryAt = Date.now() + SOUNDTRACK_RETRY_MS;
      },
    );
  }

  private stopSoundtrack(): void {
    const { track } = this;
    if (track === null) return;
    this.track = null;
    clearInterval(track.timer);
    this.cursors.set(track.skin, track.player.cursor);
    track.player.stop();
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
    this.duckEnd = now + DUCK_MS / 1000 + 0.1;
  }

  /** Seconds to hold `id` back so it does not start under a louder cue of the same moment (AFTER_MS). */
  private delayOf(id: AnySfxId, now: number): number {
    let at = now;
    for (const [before, ms] of AFTER_MS[id] ?? []) {
      const t = this.startsAt.get(before);
      if (t !== undefined && at - t < ms / 1000) at = Math.max(at, t + ms / 1000);
    }
    return at - now;
  }

  private musicLevel(): number {
    return this.settings.on ? this.settings.music / 100 : 0;
  }

  private applyVolumes(): void {
    // Sound audit r2 L1 (D400): a duck still running would bring the music bus back to its old level after this.
    // Only when the music level changes: another slider moved under a fanfare leaves its duck alone.
    const changed = this.musicLevel() !== this.musicSet;
    this.musicSet = this.musicLevel();
    if (
      changed &&
      this.music !== null &&
      this.ctx !== null &&
      this.ctx.currentTime < this.duckEnd
    ) {
      this.music.gain.cancelScheduledValues(0);
      this.duckEnd = 0;
    }
    if (this.music !== null) this.music.gain.value = this.musicLevel();
    if (this.effects !== null) {
      this.effects.gain.value = this.settings.on ? this.settings.effects / 100 : 0;
    }
    this.applySoundtrack();
  }

  private buffer(ctx: AudioContext, id: AnySfxId): AudioBuffer {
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
      ? (pattern) => void navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern])
      : null,
    async (skin) => {
      const [{ Soundtrack }, score] = await Promise.all([
        import('./soundtrack.ts'),
        import('./score/index.ts').then((m) => m.loadScore(skin)),
      ]);
      return (ctx, out, from) => new Soundtrack(ctx, out, score, from);
    },
  );
  return engine;
}

/** The main action of a screen: the design-system primary (`rl-cta`: ContextButton or Button variant primary). */
const CONFIRM_SELECTOR = '.rl-cta';
/**
 * Every control that answers a tap (redesign G6, audit game feel H6): buttons, tabs, switches, segments and list
 * options. A switch or segment is a hidden native input inside its label: the label's click reaches the input as a
 * second click, so the label itself is not listed and the input sounds once.
 */
const TAP_SELECTOR = [
  'button',
  'a[href]',
  '[role=button]',
  '[role=tab]',
  '[role=option]',
  '[role=combobox]',
  '[role=menuitem]',
  'input[type=checkbox]',
  'input[type=radio]',
].join(', ');

/** Which tap a click is: the CTA confirm, a plain tap, or none (not a control, or a disabled one). */
export function tapKind(target: EventTarget | null): 'confirm' | 'tap' | null {
  if (!(target instanceof Element)) return null;
  const control = target.closest(TAP_SELECTOR);
  if (control === null) return null;
  if (control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true') return null;
  return control.matches(CONFIRM_SELECTOR) ? 'confirm' : 'tap';
}

/**
 * Page wiring (#91 decision 7): the context starts on the first gesture (autoplay rules) and resumes when the page
 * comes back to the foreground. Every control answers a tap with a quiet click and a light buzz; the main action with
 * a lower «confirm» and a stronger buzz (redesign G6). Returns the cleanup.
 */
/** The stored sound settings (settings.ts `soundStore()`), passed in to keep this module free of storage. */
export interface SoundSource {
  readonly get: () => SoundSettings;
  readonly subscribe: (listener: () => void) => () => void;
}

export function installAudio(
  doc: Document,
  engine: AudioEngine = audio(),
  sound: SoundSource | null = null,
): () => void {
  const unlock = (): void => engine.unlock();
  const visible = (): void => {
    if (doc.visibilityState === 'visible') engine.unlock();
  };
  const tap = (e: Event): void => {
    const kind = tapKind(e.target);
    if (kind === null) return;
    engine.play(kind === 'confirm' ? 'sfx.ui.confirm' : 'sfx.ui.tap');
    engine.haptic(kind === 'confirm' ? CONFIRM_HAPTIC_MS : TAP_HAPTIC_MS);
  };
  // Sound audit H3 (D315): the stored switches and volumes rule the whole page, the hub and menus included.
  const apply = (): void => {
    if (sound !== null) engine.setSettings(sound.get());
  };
  apply();
  const unsubscribe = sound?.subscribe(apply);
  ambientSession(doc);
  for (const type of UNLOCK_EVENTS) doc.addEventListener(type, unlock, true);
  doc.addEventListener('visibilitychange', visible);
  doc.addEventListener('click', tap, true);
  return () => {
    for (const type of UNLOCK_EVENTS) doc.removeEventListener(type, unlock, true);
    doc.removeEventListener('visibilitychange', visible);
    doc.removeEventListener('click', tap, true);
    unsubscribe?.();
  };
}

/**
 * Gestures that may start audio (sound audit H4): the user-activation events of the HTML standard and WebKit
 * (`touchend`, `pointerup`, `click`, `keydown`), plus `pointerdown`, which is one for a mouse. The click unlock runs
 * before the tap sound of the same click (both capture, unlock added first), so even the first tap is heard.
 */
export const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

/**
 * Sound audit D315: the game never stops the player's own music and stays silent with the iPhone's ring switch off.
 * Safari 16.4+ exposes the Audio Session API; `ambient` mixes with other audio and obeys the silent switch. Elsewhere
 * there is no such API and Web Audio already mixes.
 */
export function ambientSession(doc: Document): void {
  const nav = doc.defaultView?.navigator as
    (Navigator & { audioSession?: { type: string } }) | undefined;
  const session = nav?.audioSession;
  if (session === undefined) return;
  try {
    session.type = 'ambient';
  } catch {
    // Read-only in some builds: the default already behaves the same for Web Audio alone.
  }
}
