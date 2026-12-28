/**
 * Spec §25 З580, З581: the soundtrack. The scores as data (every tune fills its bars, white keys only), the
 * instruments in tune, the player on a mocked audio clock (nothing piles up after a freeze, a stop ends every sound,
 * the hush under «Твій хід»), and the engine that loads it only when it can be heard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cricket, gull, lark, peep, surf, tit, wind, WIND_S } from './nature.ts';
import {
  AudioEngine,
  SOUNDTRACK_AHEAD_S,
  SOUNDTRACK_RETRY_MS,
  SOUNDTRACK_TICK_MS,
  type SoundtrackLoader,
} from './engine.ts';
import { loadScore, scoreOf, SCORED_SKINS } from './score/index.ts';
import {
  barsOf,
  barSamples,
  FADE_OUT_S,
  HUSH_GAIN,
  LEAD_IN_S,
  parseTune,
  pitch,
  REST_S,
  Soundtrack,
  stringSamples,
} from './soundtrack.ts';
import { followSoundtrack } from './useSoundtrack.ts';

const scores = await Promise.all(
  SCORED_SKINS.map(async (skin) => [skin, await loadScore(skin)] as const),
);

describe.each(scores)('the score of %s', (_skin, score) => {
  it('every tune is as long as its chords, every figure and chord exists', () => {
    for (const piece of score.pieces) {
      for (const [name, s] of Object.entries(piece.sections)) {
        const bars = s.chords.split(' ').length;
        const beats = parseTune(s.tune).reduce((sum, n) => sum + n.beats, 0);
        expect([piece.name, name, beats]).toEqual([piece.name, name, bars * piece.beats]);
      }
      piece.forms.forEach((_, form) => {
        for (const bar of barsOf(score, piece, form)) {
          expect(bar.chord).toHaveLength(5);
          for (const w of bar.figure) expect(w === '-' || Number(w) in bar.chord).toBe(true);
          expect(bar.figure.length).toBeGreaterThan(1);
        }
      });
    }
  });

  it('a piece lasts between one and a half and four minutes, and is not the same twice in a row', () => {
    for (const piece of score.pieces) {
      expect(piece.forms.length).toBeGreaterThan(1);
      expect(new Set(piece.forms.map((f) => JSON.stringify(f))).size).toBe(piece.forms.length);
      piece.forms.forEach((_, form) => {
        const s = barsOf(score, piece, form).length * piece.beat * piece.beats;
        expect(s).toBeGreaterThan(90);
        expect(s).toBeLessThan(240);
      });
    }
  });

  it('tunes stay between C4 and G5, under the bells of the game’s cues', () => {
    for (const piece of score.pieces)
      for (const s of Object.values(piece.sections))
        for (const n of parseTune(s.tune)) {
          if (n.midi === null) continue;
          expect(n.midi).toBeGreaterThanOrEqual(pitch('C4'));
          expect(n.midi).toBeLessThanOrEqual(pitch('G5'));
        }
  });
});

describe('notes', () => {
  it('reads pitches and rests, refuses anything else', () => {
    expect(pitch('A4')).toBe(69);
    expect(parseTune('A4:1.5 -:.5 | C4:1')).toEqual([
      { at: 0, beats: 1.5, midi: 69 },
      { at: 1.5, beats: 0.5, midi: null },
      { at: 2, beats: 1, midi: 60 },
    ]);
    for (const bad of ['H4:1', 'A4', 'A#4:1', 'A4:0']) expect(() => parseTune(bad)).toThrow();
  });

  it('a skin without a soundtrack of its own plays the island’s', () => {
    expect(scoreOf('skin.ua')).toBe('skin.ua');
    expect(scoreOf('skin.not-yet')).toBe('skin.island');
    expect(scoreOf('constructor')).toBe('skin.island');
  });
});

/** Strength of `f` in the samples (one Fourier bin, Hann window). */
function strength(s: Float32Array, f: number, rate: number): number {
  const from = Math.floor(0.05 * rate);
  const n = Math.min(s.length - from, Math.floor(0.5 * rate));
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const v = (s[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    re += v * Math.cos((2 * Math.PI * f * i) / rate);
    im += v * Math.sin((2 * Math.PI * f * i) / rate);
  }
  return Math.hypot(re, im);
}

describe('instruments', () => {
  const RATE = 24_000;
  it.each([92.5, 220, 440, 740])('a string at %d Hz is in tune within 5 cents', (f) => {
    const s = stringSamples(f, { kind: 'string', decay: 2.6, bright: 0.55, gain: 1 }, RATE);
    let best = 0;
    let off = 0;
    for (let c = -40; c <= 40; c += 2) {
      const m = strength(s, f * 2 ** (c / 1200), RATE);
      if (m > best) [best, off] = [m, c];
    }
    expect(Math.abs(off)).toBeLessThanOrEqual(5);
  });

  it('strings and bars peak at full scale at most, start and end in silence', () => {
    for (const s of [
      stringSamples(220, { kind: 'string', decay: 2, bright: 0.5, gain: 1 }, RATE),
      barSamples(440, { kind: 'bar', partials: [[1, 1, 1]], gain: 1 }, RATE),
    ]) {
      expect(Math.max(...s.map(Math.abs))).toBeLessThanOrEqual(1);
      expect(s[0]).toBe(0);
      expect(Math.abs(s.at(-1) ?? 1)).toBeLessThan(1e-6);
    }
  });

  it.each(
    Object.entries({ lark, tit, cricket, peep, gull, surf, wind: (r: number) => wind(r, 420) }),
  )('%s: the same every time, within −1…1, not silent', (_name, make) => {
    const a = make(16_000);
    expect(make(16_000)).toEqual(a);
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.3);
  });

  it('the wind loops without a click', () => {
    const s = wind(8_000, 420);
    expect(s).toHaveLength(WIND_S * 8_000);
    let typical = 0;
    for (let i = 1; i < s.length; i++)
      typical = Math.max(typical, Math.abs((s[i] ?? 0) - (s[i - 1] ?? 0)));
    expect(Math.abs((s[0] ?? 0) - (s.at(-1) ?? 0))).toBeLessThanOrEqual(typical);
  });
});

class Param {
  value = 1;
  readonly calls: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.calls.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(['ramp', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.calls.push(['cancel', 0, t]);
  }
}

class Source {
  buffer: unknown = null;
  loop = false;
  type = '';
  readonly playbackRate = new Param();
  readonly frequency = new Param();
  readonly detune = new Param();
  onended: (() => void) | null = null;
  startedAt = -1;
  stoppedAt: number | null = null;
  connect<T>(to: T): T {
    return to;
  }
  disconnect() {}
  setPeriodicWave() {}
  start(t: number) {
    this.startedAt = t;
  }
  stop(t: number) {
    this.stoppedAt = t;
  }
}

/** Just enough of a BaseAudioContext, with a clock the test moves. */
class Ctx {
  state = 'running';
  currentTime = 100;
  sampleRate = 8000;
  readonly destination = {};
  readonly sources: Source[] = [];
  readonly gains: { gain: Param; connect: (n: unknown) => unknown }[] = [];
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
  private node<T extends object>(more: T) {
    return Object.assign({ connect: (n: unknown) => n, disconnect: () => undefined }, more);
  }
  createGain() {
    const g = this.node({ gain: new Param() });
    this.gains.push(g);
    return g;
  }
  createDynamicsCompressor() {
    const p = () => new Param();
    return this.node({ threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
  createConvolver() {
    return this.node({ buffer: null });
  }
  createBiquadFilter() {
    return this.node({ type: '', frequency: new Param() });
  }
  createStereoPanner() {
    return this.node({ pan: new Param() });
  }
  createPeriodicWave() {
    return {};
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: () => undefined };
  }
  createBufferSource() {
    const s = new Source();
    this.sources.push(s);
    return s;
  }
  createOscillator() {
    return this.createBufferSource();
  }
}
const asCtx = (c: Ctx) => c as unknown as AudioContext;

describe('the player', () => {
  const [, score] = scores[0] ?? [];
  if (score === undefined) throw new Error('no scores');
  const make = (ctx: Ctx, from?: { piece: number; bar: number }) =>
    new Soundtrack(asCtx(ctx), ctx.destination as AudioNode, score, from);

  it('starts with nature, then plays bar by bar, each note once and none in the past', () => {
    const ctx = new Ctx();
    const t = make(ctx);
    t.advance(100 + LEAD_IN_S - 0.5);
    expect(t.cursor).toEqual({ piece: 0, bar: 0 });
    for (let k = 0; k < 20; k++) {
      ctx.currentTime += 1;
      const before = ctx.sources.length;
      t.advance(ctx.currentTime + 4);
      t.advance(ctx.currentTime + 4);
      for (const s of ctx.sources.slice(before))
        expect(s.startedAt).toBeGreaterThanOrEqual(ctx.currentTime);
    }
    // 20 s on, 3 s of nature first, bars of 2.4 s: the bar heard now, not the one scheduled 4 s ahead.
    expect(t.cursor).toEqual({ piece: 0, bar: 7 });
  });

  it('after a frozen page it goes on from now: a minute lost does not pile up', () => {
    const ctx = new Ctx();
    const t = make(ctx);
    t.advance(110);
    ctx.currentTime = 110;
    const { bar } = t.cursor;
    const count = ctx.sources.length;
    ctx.currentTime = 170;
    t.advance(174);
    ctx.currentTime = 174;
    expect(t.cursor.bar - bar).toBeLessThanOrEqual(2);
    for (const s of ctx.sources.slice(count)) expect(s.startedAt).toBeGreaterThanOrEqual(170);
  });

  it('rests after a piece, longer later on, and takes another arrangement next time round', () => {
    const ctx = new Ctx();
    const bars = barsOf(score, score.pieces[0] as (typeof score.pieces)[0], 0).length;
    const t = make(ctx, { piece: 0, bar: bars });
    const end = 100 + LEAD_IN_S;
    t.advance(end + 1);
    ctx.currentTime = end + 1;
    expect(t.cursor).toEqual({ piece: 1, bar: 0 });
    const count = ctx.sources.length;
    t.advance(end + REST_S[0] + 6);
    // Nature alone in the rest: its sounds have no more than one source each, a bar of the piece many.
    const inRest = ctx.sources.slice(count).filter((s) => s.startedAt < end + REST_S[0]);
    expect(inRest.length).toBeLessThan(8);
    ctx.currentTime = end + REST_S[0] + 5;
    expect(t.cursor).toEqual({ piece: 1, bar: 1 });
    expect([...REST_S].sort((a, b) => a - b)).toEqual([...REST_S]);
  });

  it('a stop fades out and ends every sound, those not started yet too', () => {
    const ctx = new Ctx();
    const t = make(ctx);
    t.advance(112);
    ctx.currentTime = 108;
    t.stop();
    for (const s of ctx.sources) expect(s.stoppedAt).toBeCloseTo(108 + FADE_OUT_S);
  });

  it('the hush: 12 dB down at once, back slowly; a countdown keeps it down', () => {
    const ctx = new Ctx();
    const t = make(ctx);
    const level = ctx.gains[1]?.gain;
    t.hush();
    expect(level?.calls.slice(-4)).toEqual([
      ['set', 1, 100],
      ['ramp', HUSH_GAIN, 100.04],
      ['set', HUSH_GAIN, 101.4],
      ['ramp', 1, 102.8],
    ]);
    ctx.currentTime = 101;
    t.hush();
    expect(level?.calls.slice(-5)[1]).toEqual(['set', HUSH_GAIN, 101]);
    expect(level?.calls.at(-1)).toEqual(['ramp', 1, 103.8]);
  });
});

describe('the engine and the soundtrack', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const flush = () => vi.advanceTimersByTimeAsync(0);
  const ON = { music: 50, effects: 80, on: true, vibration: true };

  function setup() {
    const ctx = new Ctx();
    ctx.state = 'suspended';
    ctx.resume = async () => {
      ctx.state = 'running';
    };
    const players: { advance: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
    const starts: unknown[] = [];
    const hush = vi.fn();
    const load = vi.fn<SoundtrackLoader>(async (skin) => (_ctx, _out, from) => {
      starts.push([skin, from]);
      const p = { advance: vi.fn(), stop: vi.fn(), hush, cursor: { piece: 2, bar: 7 } };
      players.push(p);
      return p as unknown as Soundtrack;
    });
    const e = new AudioEngine(() => asCtx(ctx), null, load);
    return { ctx, e, load, players, starts, hush };
  }

  it('loads nothing before the first gesture, then plays and is topped up', async () => {
    const { ctx, e, load, players } = setup();
    e.setSoundtrack('skin.ua');
    await flush();
    expect(load).not.toHaveBeenCalled();
    e.unlock();
    await flush();
    expect(load.mock.calls).toEqual([['skin.ua']]);
    expect(e.soundtrackPlaying).toBe('skin.ua');
    expect(players[0]?.advance).toHaveBeenLastCalledWith(ctx.currentTime + SOUNDTRACK_AHEAD_S);
    await vi.advanceTimersByTimeAsync(3 * SOUNDTRACK_TICK_MS);
    expect(players[0]?.advance).toHaveBeenCalledTimes(4);
    expect(SOUNDTRACK_AHEAD_S * 1000).toBeGreaterThan(2 * SOUNDTRACK_TICK_MS);
  });

  it('music at 0 or the sound off: never loaded, and a playing one stops', async () => {
    const { e, load, players } = setup();
    e.setSettings({ ...ON, music: 0 });
    e.setSoundtrack('skin.ua');
    e.unlock();
    await flush();
    expect(load).not.toHaveBeenCalled();
    e.setSettings(ON);
    await flush();
    expect(e.soundtrackPlaying).toBe('skin.ua');
    e.setSettings({ ...ON, effects: 10 });
    expect(players).toHaveLength(1);
    e.setSettings({ ...ON, on: false });
    expect(e.soundtrackPlaying).toBeNull();
    expect(players[0]?.stop).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(players[0]?.advance).toHaveBeenCalledTimes(1);
  });

  it('a hidden page is silent, and the tune goes on from its place after; another skin starts its own', async () => {
    const { e, starts, players } = setup();
    e.unlock();
    let seen = 'visible';
    const listeners = new Set<() => void>();
    const doc = {
      get visibilityState() {
        return seen;
      },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    } as unknown as Document;
    const off = followSoundtrack(doc, 'skin.ua', e);
    await flush();
    seen = 'hidden';
    for (const l of listeners) l();
    expect(e.soundtrackPlaying).toBeNull();
    expect(players[0]?.stop).toHaveBeenCalled();
    seen = 'visible';
    for (const l of listeners) l();
    await flush();
    e.setSoundtrack('skin.island');
    await flush();
    expect(starts).toEqual([
      ['skin.ua', undefined],
      ['skin.ua', { piece: 2, bar: 7 }],
      ['skin.island', undefined],
    ]);
    off();
    expect(listeners.size).toBe(0);
  });

  it('hidden while it loads: nothing starts', async () => {
    const { e, players } = setup();
    e.unlock();
    e.setSoundtrack('skin.ua');
    e.setSoundtrack(null);
    await flush();
    expect(players).toHaveLength(0);
    expect(e.soundtrackPlaying).toBeNull();
  });

  it('a player that throws on its start leaves nothing behind and is not tried at every tap', async () => {
    const { e, load } = setup();
    const stop = vi.fn();
    load.mockResolvedValue(() => {
      const advance = () => {
        throw new Error('no such node');
      };
      return {
        advance,
        stop,
        hush: vi.fn(),
        cursor: { piece: 0, bar: 0 },
      } as unknown as Soundtrack;
    });
    e.setSoundtrack('skin.ua');
    e.unlock();
    await flush();
    e.unlock();
    await flush();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(e.soundtrackPlaying).toBeNull();
  });

  it('a load that failed is tried again after a while, by the next gesture', async () => {
    const { e, load } = setup();
    load.mockRejectedValueOnce(new Error('offline'));
    e.setSoundtrack('skin.ua');
    e.unlock();
    await flush();
    e.unlock();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SOUNDTRACK_RETRY_MS);
    e.unlock();
    await flush();
    expect(e.soundtrackPlaying).toBe('skin.ua');
  });

  it('«Твій хід» and the countdown hush it; a hop, a coin or a silent game do not', async () => {
    const { e, hush } = setup();
    e.setSoundtrack('skin.ua');
    e.unlock();
    await flush();
    e.play('sfx.hop');
    e.play('sfx.buy');
    expect(hush).not.toHaveBeenCalled();
    e.play('sfx.island.turn');
    e.play('sfx.timer.warn');
    e.play('sfx.island.timer.last');
    expect(hush).toHaveBeenCalledTimes(3);
    e.setSettings({ ...ON, effects: 0 });
    e.play('sfx.island.turn');
    expect(hush).toHaveBeenCalledTimes(3);
  });
});
