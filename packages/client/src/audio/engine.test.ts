/**
 * #91: the sound engine with a mocked AudioContext: buses and limiter, voice cap with hops dropped first, music ducking
 * schedule, resume on a gesture and in the foreground, and the animation modes (decision 7).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SOUND,
  DUCK_GAIN,
  DUCK_MS,
  MAX_VOICES,
  AudioEngine,
  installAudio,
} from './engine.ts';
import { SFX_IDS, STATE_CUES, type SfxId } from './ids.ts';
import { synthesize } from './synth.ts';

type Call = [string, number, number?];

class Param {
  value = 1;
  readonly calls: Call[] = [];
  setValueAtTime(v: number, t: number) {
    this.calls.push(['set', v, t]);
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(['ramp', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.calls.push(['cancel', t]);
  }
}

class Node {
  readonly out: Node[] = [];
  connect(n: Node) {
    this.out.push(n);
    return n;
  }
}

class Gain extends Node {
  readonly gain = new Param();
}

class Source extends Node {
  buffer: { duration: number } | null = null;
  readonly detune = new Param();
  onended: (() => void) | null = null;
  started = false;
  stoppedAt: number | null = null;
  start() {
    this.started = true;
  }
  stop(t: number) {
    this.stoppedAt = t;
  }
}

class Ctx {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 10;
  sampleRate = 8000;
  readonly destination = new Node();
  readonly sources: Source[] = [];
  readonly gains: Gain[] = [];
  panners = 0;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  createGain() {
    const g = new Gain();
    this.gains.push(g);
    return g;
  }
  createDynamicsCompressor() {
    return Object.assign(new Node(), {
      threshold: new Param(),
      knee: new Param(),
      ratio: new Param(),
      attack: new Param(),
      release: new Param(),
    });
  }
  createStereoPanner() {
    this.panners++;
    return Object.assign(new Node(), { pan: new Param() });
  }
  createBufferSource() {
    const s = new Source();
    this.sources.push(s);
    return s;
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: () => undefined };
  }
}

function setup(vibrate: ((pattern: number | readonly number[]) => void) | null = null) {
  const ctx = new Ctx();
  const make = vi.fn(() => ctx as unknown as AudioContext);
  const e = new AudioEngine(make, vibrate);
  return { ctx, make, e };
}

async function running() {
  const s = setup();
  s.e.unlock();
  await Promise.resolve();
  return s;
}

describe('context and buses', () => {
  it('nothing exists or plays before a gesture; the gesture creates and resumes the context once', async () => {
    const { ctx, make, e } = setup();
    e.play('sfx.buy');
    expect(make).not.toHaveBeenCalled();
    const doc = new EventTarget() as unknown as Document;
    const remove = installAudio(doc, e);
    doc.dispatchEvent(new Event('pointerdown'));
    doc.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    expect(make).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    e.play('sfx.buy');
    expect(e.playing).toEqual(['sfx.buy']);
    remove();
  });

  it('back in the foreground the suspended context resumes', async () => {
    const { ctx, e } = setup();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    installAudio(doc as unknown as Document, e);
    e.unlock();
    await Promise.resolve();
    ctx.state = 'suspended';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('a refused resume (Safari outside a gesture) is swallowed and retried on the next unlock', async () => {
    const { ctx, e } = setup();
    ctx.resume.mockImplementationOnce(() => Promise.reject(new Error('not allowed')));
    e.unlock();
    await Promise.resolve();
    expect(ctx.state).toBe('suspended');
    e.unlock();
    await Promise.resolve();
    expect(ctx.state).toBe('running');
  });

  it('volumes: effects 80 and music 50 by default, sound off silences both', async () => {
    const { ctx, e } = await running();
    const [music, effects] = ctx.gains;
    expect([music?.gain.value, effects?.gain.value]).toEqual([0.5, 0.8]);
    e.setSettings({ music: 50, effects: 80, on: false, vibration: false });
    expect([music?.gain.value, effects?.gain.value]).toEqual([0, 0]);
    e.play('sfx.buy');
    expect(e.playing).toEqual([]);
  });
});

describe('mixing (decision 8)', () => {
  it('at most 8 voices: the oldest hop goes first, then the oldest sound', async () => {
    const { ctx, e } = await running();
    e.play('sfx.buy');
    e.play('sfx.hop');
    for (let i = 0; i < MAX_VOICES - 2; i++) e.play('sfx.card');
    expect(e.playing).toHaveLength(MAX_VOICES);
    e.play('sfx.dice');
    expect(e.playing).toHaveLength(MAX_VOICES);
    expect(e.playing).not.toContain('sfx.hop');
    expect(ctx.sources[1]?.stoppedAt).not.toBeNull();
    e.play('sfx.dice');
    expect(e.playing[0]).toBe('sfx.card');
    expect(ctx.sources[0]?.stoppedAt).not.toBeNull();
  });

  it('win, bankruptcy and a full group duck the music by 6 dB for 400 ms', async () => {
    const { ctx, e } = await running();
    const music = ctx.gains[0];
    e.play('sfx.coins.big');
    expect(music?.gain.calls).toEqual([]);
    e.play('sfx.win');
    const t = ctx.currentTime;
    expect(music?.gain.calls).toEqual([
      ['cancel', t],
      ['set', 0.5, t],
      ['ramp', 0.5 * DUCK_GAIN, t + 0.03],
      ['set', 0.5 * DUCK_GAIN, t + DUCK_MS / 1000],
      ['ramp', 0.5, t + DUCK_MS / 1000 + 0.1],
    ]);
  });

  it('hops step their pitch by index within ±2 semitones', async () => {
    const { ctx, e } = await running();
    for (let i = 0; i < 6; i++) e.play('sfx.hop', { index: i });
    expect(ctx.sources.map((s) => s.detune.value)).toEqual([-200, -100, 0, 100, 200, -200]);
  });

  it('skip fades every sound out in 50 ms', async () => {
    const { ctx, e } = await running();
    e.play('sfx.win');
    e.play('sfx.dice');
    e.stopAll();
    expect(e.playing).toEqual([]);
    expect(ctx.sources.map((s) => s.stoppedAt)).toEqual([10.05, 10.05]);
  });
});

describe('animation modes (decision 7)', () => {
  it('none: only state cues', async () => {
    const { e } = await running();
    e.setMode('none');
    const heard = SFX_IDS.filter((id) => {
      e.stopAll();
      e.play(id);
      return e.playing.includes(id);
    });
    expect(new Set(heard)).toEqual(STATE_CUES);
    expect(heard).not.toContain('sfx.hop');
    expect(heard).not.toContain('sfx.dice');
  });

  it('reduced: every effect, without stereo pan', async () => {
    const { ctx, e } = await running();
    e.play('sfx.hop', { pan: 0.5 });
    expect(ctx.panners).toBe(1);
    e.setMode('reduced');
    e.play('sfx.hop', { pan: 0.5 });
    e.play('sfx.dice');
    expect(ctx.panners).toBe(1);
    expect(e.playing).toHaveLength(3);
  });

  it('fast: state cues keep their final note (sound audit M8)', async () => {
    const { ctx, e } = await running();
    e.setMode('fast');
    e.play('sfx.win');
    expect(ctx.sources[0]?.stoppedAt).toBeNull();
  });

  it('fast: motion cues end early with a fade, never sped up (no pitch shift)', async () => {
    const { ctx, e } = await running();
    e.setMode('fast');
    e.play('sfx.double');
    const src = ctx.sources[0];
    expect(src?.detune.value).toBe(1);
    expect(src?.stoppedAt).toBeCloseTo(10 + (src?.buffer?.duration ?? 0) * 0.4);
  });

  it('normal: sounds run to their end', async () => {
    const { ctx, e } = await running();
    e.play('sfx.win');
    expect(ctx.sources[0]?.stoppedAt).toBeNull();
  });
});

describe('vibration and the default sounds', () => {
  it('timer warning and an incoming trade vibrate when the switch is on', () => {
    const vibrate = vi.fn();
    const { e } = setup(vibrate);
    e.play('sfx.timer.warn');
    e.play('sfx.buy');
    e.setSettings({ music: 50, effects: 80, on: true, vibration: false });
    e.play('sfx.trade.in');
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it.each(SFX_IDS.map((id) => [id]))('%s: deterministic, within −1…1, not silent', (id: SfxId) => {
    const a = synthesize(id, 8000);
    expect(a).toEqual(synthesize(id, 8000));
    expect(a.length).toBeGreaterThan(0);
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(1);
  });
});

describe('haptic (island audit M6)', () => {
  it('buzzes only with the vibration switch on', () => {
    const vibrate = vi.fn();
    const { e } = setup(vibrate);
    e.haptic(10);
    expect(vibrate).toHaveBeenCalledWith(10);
    e.setSettings({ ...DEFAULT_SOUND, vibration: false });
    e.haptic(10);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});

describe('redesign G6: the win buzzes a pattern', () => {
  it('sfx.win vibrates [30, 60, 30]; other cues without a haptic stay still', () => {
    const vibrate = vi.fn();
    const { e } = setup(vibrate);
    e.play('sfx.buy');
    e.play('sfx.win');
    expect(vibrate.mock.calls).toEqual([[[30, 60, 30]]]);
  });
});
