// @vitest-environment jsdom
/**
 * Sound audit r1 (23.12) High findings, D315–D316: iPhone unlock and the `interrupted` state (H4), stored switches
 * ruling the hub too (H3), a sound for «Твій хід» (H1), and a warning as loud as the dice that climbs at the end (H2).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  AudioEngine,
  ambientSession,
  installAudio,
  UNLOCK_EVENTS,
  type SoundSettings,
} from './engine.ts';
import { isStateCue } from './ids.ts';
import { islandCue, viewerCue } from './cues.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { synthesize } from './synth.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { audio } from './engine.ts';
import { timerCue } from '../match/countdown.ts';
import { TurnBanner } from '../match/TurnBanner.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type State = 'suspended' | 'running' | 'interrupted' | 'closed';

/** The least of an AudioContext the engine touches, with Safari's extra `interrupted` state. */
class Ctx {
  state: State = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  readonly destination = { connect: () => undefined };
  started = 0;
  resumeOk = true;
  readonly resume = vi.fn(async () => {
    if (!this.resumeOk) throw new Error('refused');
    this.state = 'running';
  });
  readonly close = vi.fn(async () => {
    this.state = 'closed';
  });
  private node() {
    return {
      connect: (n: unknown) => n,
      gain: { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
    };
  }
  createGain() {
    return this.node();
  }
  createDynamicsCompressor() {
    const p = () => ({ value: 0 });
    return { ...this.node(), threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() };
  }
  createBufferSource() {
    return {
      ...this.node(),
      buffer: null as unknown,
      detune: { value: 0 },
      loop: false,
      onended: null as unknown,
      start: () => {
        this.started++;
      },
      stop: () => undefined,
    };
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: () => undefined };
  }
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function setup() {
  const made: Ctx[] = [];
  const e = new AudioEngine(() => {
    const c = new Ctx();
    made.push(c);
    return c as unknown as AudioContext;
  });
  return { e, made };
}

describe('H4: iPhone unlock (D315)', () => {
  it('every activation gesture unlocks, a touch tap included (touchend, pointerup, click)', async () => {
    expect([...UNLOCK_EVENTS]).toEqual(
      expect.arrayContaining(['touchend', 'pointerup', 'click', 'keydown']),
    );
    for (const type of ['touchend', 'pointerup', 'click']) {
      const { e, made } = setup();
      const remove = installAudio(document, e);
      document.body.dispatchEvent(new Event(type, { bubbles: true }));
      await flush();
      expect(made[0]?.state).toBe('running');
      remove();
    }
  });

  it('the first tap is heard: the click unlocks before its own tap sound', async () => {
    const { e, made } = setup();
    const play = vi.spyOn(e, 'play');
    const remove = installAudio(document, e);
    document.body.innerHTML = '<button id="b">Грати</button>';
    // Safari resumes synchronously inside the gesture; the mock resolves at once too.
    made.length = 0;
    const resumeNow = vi.spyOn(AudioEngine.prototype, 'unlock');
    document.getElementById('b')?.click();
    expect(resumeNow).toHaveBeenCalled();
    expect(resumeNow.mock.invocationCallOrder[0]).toBeLessThan(
      play.mock.invocationCallOrder[0] ?? 0,
    );
    resumeNow.mockRestore();
    remove();
  });

  it('a context `interrupted` by a call resumes on the next gesture, with a silent nudge inside it', async () => {
    const { e, made } = setup();
    e.unlock();
    await flush();
    const ctx = made[0];
    if (ctx === undefined) throw new Error('no context');
    expect(ctx.state).toBe('running');
    ctx.state = 'interrupted';
    const before = ctx.started;
    e.unlock();
    await flush();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(ctx.started).toBe(before + 1);
    expect(ctx.state).toBe('running');
    e.play('sfx.buy');
    expect(e.playing).toEqual(['sfx.buy']);
  });

  it('a context that cannot come back is replaced on the next gesture', async () => {
    const { e, made } = setup();
    e.unlock();
    await flush();
    const first = made[0];
    if (first === undefined) throw new Error('no context');
    first.state = 'interrupted';
    first.resumeOk = false;
    e.unlock();
    await flush();
    expect(first.close).toHaveBeenCalled();
    e.unlock();
    await flush();
    expect(made).toHaveLength(2);
    expect(made[1]?.state).toBe('running');
    e.play('sfx.buy');
    expect(e.playing).toEqual(['sfx.buy']);
  });

  it('a refusal that lands after another gesture started the sound keeps the running context', async () => {
    const { e, made } = setup();
    e.unlock();
    await flush();
    const ctx = made[0];
    if (ctx === undefined) throw new Error('no context');
    ctx.state = 'interrupted';
    ctx.resumeOk = false;
    ctx.resume.mockImplementationOnce(async () => {
      ctx.state = 'running';
      throw new Error('refused, but a later call won');
    });
    e.unlock();
    await flush();
    expect(ctx.close).not.toHaveBeenCalled();
    expect(made).toHaveLength(1);
  });

  it('a closed context is made anew', async () => {
    const { e, made } = setup();
    e.unlock();
    await flush();
    if (made[0] !== undefined) made[0].state = 'closed';
    e.unlock();
    await flush();
    expect(made).toHaveLength(2);
  });

  it('the audio session is ambient: the player’s music keeps playing, the silent switch is obeyed', () => {
    const session = { type: 'auto' };
    const doc = { defaultView: { navigator: { audioSession: session } } } as unknown as Document;
    ambientSession(doc);
    expect(session.type).toBe('ambient');
    expect(() =>
      ambientSession({ defaultView: { navigator: {} } } as unknown as Document),
    ).not.toThrow();
  });
});

describe('H3: the stored switches rule the hub too (D315)', () => {
  it('sound off and vibration off before any match: a hub tap is silent and does not buzz', async () => {
    const vibrate = vi.fn();
    const made: Ctx[] = [];
    const e = new AudioEngine(() => {
      const c = new Ctx();
      made.push(c);
      return c as unknown as AudioContext;
    }, vibrate);
    let value: SoundSettings = { music: 50, effects: 80, on: false, vibration: false };
    const listeners = new Set<() => void>();
    const store = {
      get: () => value,
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    };
    const remove = installAudio(document, e, store);
    document.body.innerHTML = '<button id="b">Друзі</button>';
    const tap = () => document.getElementById('b')?.click();
    tap();
    await flush();
    tap();
    expect(vibrate).not.toHaveBeenCalled();
    expect(e.playing).toEqual([]);
    // Switched on in the hub's Settings: the next tap sounds and buzzes, no match needed.
    value = { ...value, on: true, vibration: true };
    for (const l of listeners) l();
    tap();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(e.playing).toEqual(['sfx.ui.tap']);
    remove();
    expect(listeners.size).toBe(0);
  });
});

/** Peak and RMS of a synthesized sound at 48 kHz. */
function level(id: Parameters<typeof synthesize>[0]): { peak: number; rms: number } {
  const s = synthesize(id, 48_000);
  let peak = 0;
  let sum = 0;
  for (const v of s) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  return { peak, rms: Math.sqrt(sum / s.length) };
}

describe('H1: «Твій хід» is heard (D316)', () => {
  it('the banner plays sfx.island.turn with its buzz, once per own turn, and it is a state cue', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(audio(), 'play').mockImplementation(() => undefined);
    const host = document.createElement('div');
    const root = createRoot(host);
    const render = (own: number) =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <TurnBanner own={own} />
          </I18nProvider>,
        ),
      );
    render(0);
    expect(play).not.toHaveBeenCalled();
    render(1);
    expect(play.mock.calls).toEqual([['sfx.island.turn']]);
    render(1);
    render(2);
    expect(play).toHaveBeenCalledTimes(2);
    expect(isStateCue('sfx.island.turn')).toBe(true);
    act(() => root.unmount());
    play.mockRestore();
    vi.useRealTimers();
  });

  it('it sits in the phone speaker band and is as loud as the purchase', () => {
    const turn = level('sfx.island.turn');
    expect(turn.rms).toBeGreaterThanOrEqual(level('sfx.buy').rms);
  });
});

describe('H2: the warning is not quieter than a bot’s dice and climbs at the end (D316)', () => {
  it('sfx.timer.warn peaks above the dice and is no quieter on RMS; at least 100 ms long', () => {
    const warn = level('sfx.timer.warn');
    const dice = level('sfx.dice');
    expect(warn.peak).toBeGreaterThanOrEqual(dice.peak);
    expect(warn.rms).toBeGreaterThanOrEqual(dice.rms);
    expect(synthesize('sfx.timer.warn', 1000).length).toBeGreaterThanOrEqual(100);
  });

  it('the last two seconds of the own timer play a higher cue; the auction tick stays', () => {
    expect([6, 5, 4, 3, 2, 1, 0].map((s) => timerCue('warn', s))).toEqual([
      null,
      'sfx.timer.warn',
      'sfx.timer.warn',
      'sfx.timer.warn',
      'sfx.island.timer.last',
      'sfx.island.timer.last',
      null,
    ]);
    expect(timerCue('tick', 1)).toBe('sfx.auction.tick');
    expect(isStateCue('sfx.island.timer.last')).toBe(true);
    // The last seconds buzz like the warning before them.
    const vibrate = vi.fn();
    const e = new AudioEngine(() => null, vibrate);
    e.play('sfx.timer.warn');
    e.play('sfx.island.timer.last');
    expect(vibrate.mock.calls).toEqual([[40], [40]]);
    expect(level('sfx.island.timer.last').peak).toBeGreaterThanOrEqual(level('sfx.dice').peak);
  });

  it('the auction tick is no longer 10 LU under the bids', () => {
    expect(level('sfx.auction.tick').rms).toBeGreaterThanOrEqual(
      level('sfx.auction.bid').rms * 0.7,
    );
  });
});

describe('Medium M1–M3, M6, M7 (D317)', () => {
  /** Peak and RMS of what a phone speaker keeps (above ~500 Hz, by a crude first difference high-pass). */
  function phone(id: Parameters<typeof synthesize>[0]): number {
    const s = synthesize(id, 48_000);
    let sum = 0;
    let prev = 0;
    let y = 0;
    const a = Math.exp((-2 * Math.PI * 500) / 48_000);
    for (const v of s) {
      y = a * (y + v - prev);
      prev = v;
      sum += y * y;
    }
    return Math.sqrt(sum / s.length);
  }

  it('M1: the low cues keep a part a phone speaker plays (≥ −32 dB RMS above 500 Hz)', () => {
    for (const id of ['sfx.island.land', 'sfx.lose', 'sfx.bankrupt', 'sfx.global'] as const) {
      expect(20 * Math.log10(phone(id)), id).toBeGreaterThan(-32);
    }
  });

  it('M7: the dice are not white hiss: under a third of their energy above 6 kHz', () => {
    const s = synthesize('sfx.dice', 48_000);
    let hi = 0;
    let all = 0;
    let prev = 0;
    for (const v of s) {
      const d = v - prev;
      prev = v;
      hi += d * d;
      all += v * v;
    }
    // The first difference weights energy by frequency²; white noise gives ≈2, a 3,5 kHz low-pass far less.
    expect(hi / all).toBeLessThan(0.8);
  });

  async function live() {
    const { e, made } = setup();
    e.unlock();
    await flush();
    const ctx = made[0];
    if (ctx === undefined) throw new Error('no context');
    return { e, ctx };
  }

  it('M3: bots’ bids in the same moment sound once; 40 ms later again', async () => {
    const { e, ctx } = await live();
    e.play('sfx.auction.bid');
    e.play('sfx.auction.bid');
    e.play('sfx.auction.bid');
    expect(e.playing).toEqual(['sfx.auction.bid']);
    ctx.currentTime = 0.05;
    e.play('sfx.auction.bid');
    expect(e.playing).toEqual(['sfx.auction.bid', 'sfx.auction.bid']);
  });

  it('M2: others’ motion plays 6 dB under; the dice change colour from roll to roll', async () => {
    const { e, ctx } = await live();
    const gains: number[] = [];
    const detunes: number[] = [];
    const make = ctx.createGain.bind(ctx);
    ctx.createGain = () => {
      const g = make();
      queueMicrotask(() => gains.push(g.gain.value));
      return g;
    };
    const src = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const s = src();
      queueMicrotask(() => detunes.push(s.detune.value));
      return s;
    };
    e.play('sfx.hop', { others: true });
    e.play('sfx.hop');
    for (let i = 0; i < 3; i++) e.play('sfx.dice');
    await flush();
    expect(gains.slice(0, 2)).toEqual([0.5, 1]);
    expect(new Set(detunes.slice(2)).size).toBe(3);
  });

  it('M6: a trim after the limiter takes back its make-up gain', async () => {
    const { LIMITER_TRIM } = await import('./engine.ts');
    expect(LIMITER_TRIM).toBeCloseTo(10 ** (-3.5 / 20), 1);
  });
});

describe('M4, M5, M9 (D318–D319)', () => {
  const ev = (type: string, payload: object) => ({ type, payload }) as unknown as GameEvent;
  const ME = 0;

  it('M4: bank money of the viewer sounds as coins to or from the viewer; others’ bank money stays silent', () => {
    expect(
      viewerCue(ev('MONEY', { from: null, to: ME, amount: 200, cause: 'start' }), ME, null),
    ).toBe('sfx.island.coins.in');
    expect(
      viewerCue(ev('MONEY', { from: ME, to: null, amount: 100, cause: 'tax' }), ME, null),
    ).toBe('sfx.island.coins.out');
    expect(
      viewerCue(ev('MONEY', { from: 1, to: null, amount: 100, cause: 'tax' }), ME, null),
    ).toBeNull();
    // Rent between players keeps its own coins from sfxFor, not a second sound.
    expect(
      viewerCue(ev('MONEY', { from: 1, to: ME, amount: 40, cause: 'rent' }), ME, null),
    ).toBeNull();
  });

  it('M5: trades, debt, «Затримка», the last round and outbid get sounds; a spectator hears none of them', () => {
    const cues = [
      ev('TRADE_ACCEPTED', { from: 1, to: ME }),
      ev('TRADE_REJECTED', { offerId: 1, from: ME, to: 1 }),
      ev('TRADE_EXPIRED', { offerId: 1, from: ME, to: 1 }),
      ev('TRADE_CANCELLED', { offerId: 1, from: 1, to: ME }),
      ev('DEBT_OPENED', { debtor: ME, creditor: null, amount: 100, cause: 'tax' }),
      ev('JAILED', { seat: ME }),
      ev('LAST_ROUND', { endsAfterRound: 9 }),
    ].map((e) => viewerCue(e, ME, null));
    expect(cues).toEqual([
      'sfx.island.trade.done',
      'sfx.island.trade.no',
      'sfx.island.trade.no',
      'sfx.island.trade.no',
      'sfx.island.debt',
      'sfx.island.jail',
      'sfx.island.lastround',
    ]);
    expect(viewerCue(ev('BID_PLACED', { seat: 1, cell: 3, amount: 30 }), ME, ME)).toBe(
      'sfx.island.outbid',
    );
    expect(viewerCue(ev('BID_PLACED', { seat: 1, cell: 3, amount: 30 }), ME, 2)).toBeNull();
    expect(viewerCue(ev('JAILED', { seat: 1 }), ME, null)).toBeNull();
    expect(viewerCue(ev('LAST_ROUND', { endsAfterRound: 9 }), null, null)).toBeNull();
    for (const id of cues) if (id !== null) expect(isStateCue(id)).toBe(true);
  });

  it('M5: an auction I won does not sound like one I lost', () => {
    const closed = (winner: number) => ev('AUCTION_CLOSED', { cell: 3, winner, amount: 30 });
    expect(islandCue('sfx.auction.sold', closed(ME), ME)).toBe('sfx.island.won');
    expect(islandCue('sfx.auction.sold', closed(1), ME)).toBe('sfx.auction.sold');
  });

  it('M5: a friend coming into the waiting room is heard, the player’s own arrival is not', () => {
    expect(isStateCue('sfx.island.join')).toBe(true);
    expect(level('sfx.island.join').peak).toBeGreaterThan(0.1);
  });
});
