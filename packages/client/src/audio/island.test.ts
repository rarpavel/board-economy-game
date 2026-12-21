/**
 * Island plan I-M8 (island audit 3 H6): the island's own sounds. A landing, coins to and from the viewer that sound
 * apart, and the sea on the music bus under a match.
 */
import { describe, expect, it, vi } from 'vitest';
import { islandCue } from './cues.ts';
import { AudioEngine, SEA_GAIN } from './engine.ts';
import { ISLAND_SFX_IDS, isStateCue, type IslandSfxId } from './ids.ts';
import { SEA_MS, soundMs, synthesize } from './synth.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { advanceMotion, finishMotion } from '../motion/clock.ts';
import { hopAlong } from '../motion/hop.ts';

const money = (from: number | null, to: number | null): GameEvent =>
  ({ type: 'MONEY', payload: { from, to, amount: 40, cause: 'rent' } }) as unknown as GameEvent;

describe('island cues', () => {
  it('rent to me rings, rent from me sounds lower; others keep the kit coins', () => {
    expect(islandCue('sfx.coins.small', money(1, 0), 0)).toBe('sfx.island.coins.in');
    expect(islandCue('sfx.coins.big', money(0, 1), 0)).toBe('sfx.island.coins.out');
    expect(islandCue('sfx.coins.small', money(1, 2), 0)).toBe('sfx.coins.small');
    expect(islandCue('sfx.coins.big', money(1, 0), null)).toBe('sfx.coins.big');
    expect(
      islandCue('sfx.buy', { type: 'PROPERTY_BOUGHT', payload: {} } as unknown as GameEvent, 0),
    ).toBe('sfx.buy');
  });

  it('money stays a state cue («Без анімацій»), the landing is motion', () => {
    expect(isStateCue('sfx.island.coins.in')).toBe(true);
    expect(isStateCue('sfx.island.coins.out')).toBe(true);
    expect(isStateCue('sfx.island.land')).toBe(false);
    expect(isStateCue('sfx.coins.small')).toBe(true);
    expect(isStateCue('sfx.hop')).toBe(false);
  });

  it.each(ISLAND_SFX_IDS.map((id) => [id]))(
    '%s: deterministic, within −1…1, not silent',
    (id: IslandSfxId) => {
      const a = synthesize(id, 8000);
      expect([...synthesize(id, 8000)]).toEqual([...a]);
      expect(a.length).toBe(Math.ceil((soundMs(id) / 1000) * 8000));
      const peak = Math.max(...a.map(Math.abs));
      expect(peak).toBeLessThanOrEqual(1);
      expect(peak).toBeGreaterThan(0.02);
    },
  );

  it('the in and out coins differ: the in coins ring longer and higher', () => {
    expect(soundMs('sfx.island.coins.in')).toBeGreaterThan(soundMs('sfx.island.coins.out') * 2);
  });

  it('the sea loops without a click: its end runs into its start', () => {
    const rate = 8000;
    const s = synthesize('sfx.island.sea', rate);
    expect(s.length).toBe((SEA_MS / 1000) * rate);
    const step = (i: number, j: number): number => Math.abs((s[i] ?? 0) - (s[j] ?? 0));
    // The seam is no bigger a step than the noise takes between neighbouring samples elsewhere.
    let typical = 0;
    for (let i = 1; i < s.length; i++) typical = Math.max(typical, step(i, i - 1));
    expect(step(s.length - 1, 0)).toBeLessThanOrEqual(typical);
  });
});

class Param {
  value = 1;
  readonly calls: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.calls.push(['set', v, t]);
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(['ramp', v, t]);
  }
  cancelScheduledValues() {}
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
  loop = false;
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

describe('the sea (island plan I-M8)', () => {
  it('waits for the context, loops quietly on the music bus and fades out; a skip leaves it', async () => {
    const ctx = new Ctx();
    const e = new AudioEngine(() => ctx as unknown as AudioContext);
    e.setSea(true);
    expect(e.seaPlaying).toBe(false);
    e.unlock();
    await Promise.resolve();
    expect(e.seaPlaying).toBe(true);
    const sea = ctx.sources[0];
    expect(sea?.loop).toBe(true);
    expect(sea?.started).toBe(true);
    // Buses: [music, effects]; the sea's own gain hangs on the music bus and fades in to −24 dB.
    const [music] = ctx.gains;
    const seaGain = ctx.gains.find((g) => g.out.includes(music as Node));
    expect(seaGain?.gain.calls.at(-1)).toEqual(['ramp', SEA_GAIN, 11.5]);
    e.stopAll();
    expect(sea?.stoppedAt).toBeNull();
    e.setSea(true);
    expect(ctx.sources).toHaveLength(1);
    e.setSea(false);
    expect(e.seaPlaying).toBe(false);
    expect(sea?.stoppedAt).toBe(11.5);
  });

  it('«Без анімацій» keeps the money cues and drops the landing', async () => {
    const ctx = new Ctx();
    const e = new AudioEngine(() => ctx as unknown as AudioContext);
    e.unlock();
    await Promise.resolve();
    e.setMode('none');
    e.play('sfx.island.land');
    e.play('sfx.island.coins.in');
    expect(e.playing).toEqual(['sfx.island.coins.in']);
  });
});

describe('landing cue (island plan I-M8)', () => {
  it('sounds once, when the last hop touches the arrival cell', () => {
    const token = { x: 0, y: 0, scale: { x: 1, y: 1 } };
    const heard: string[] = [];
    const cells = [0, 1, 2, 3].map((x) => ({ x, y: 0 }));
    hopAlong(
      token,
      cells,
      600,
      true,
      3,
      () => heard.push('hop'),
      () => heard.push('land'),
    );
    for (let t = 0; t < 580; t += 20) advanceMotion(20);
    expect(heard).toEqual(['hop', 'hop', 'hop']);
    for (let t = 0; t < 400; t += 20) advanceMotion(20);
    expect(heard).toEqual(['hop', 'hop', 'hop', 'land']);
    finishMotion();
  });
});
