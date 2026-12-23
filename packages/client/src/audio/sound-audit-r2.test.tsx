// @vitest-environment jsdom
/**
 * Sound audit r2 (23.12) Medium and Low findings, D396–D400: «Твій хід» rung once (M1), the start of a match and
 * others' rematch votes heard (M2), money from me as loud as a hop and not under a landing (M3, L3), an auction that
 * opens (M4), the auction's countdown as a state cue (M5), a duck that does not bring the sea back (L1), the debt in
 * a phone's band (L5).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Results } from '../match/Results.tsx';
import { RolePick } from '../match/RolePick.tsx';
import { TurnBanner } from '../match/TurnBanner.tsx';
import { viewerCue } from './cues.ts';
import { AudioEngine, audio, type SoundSettings } from './engine.ts';
import { isStateCue, type AnySfxId } from './ids.ts';
import { synthesize } from './synth.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class Param {
  value = 1;
  readonly calls: string[] = [];
  setValueAtTime() {
    this.calls.push('set');
  }
  linearRampToValueAtTime() {
    this.calls.push('ramp');
  }
  cancelScheduledValues() {
    this.calls.push('cancel');
  }
}

/** The least of an AudioContext the engine touches; each source keeps when it starts and whether it is cut. */
class Ctx {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 10;
  sampleRate = 8000;
  readonly destination = { connect: () => undefined };
  readonly gains: { gain: Param }[] = [];
  readonly sources: { id: number; at: number | null; stopped: boolean }[] = [];
  readonly resume = vi.fn(async () => {
    this.state = 'running';
  });
  readonly close = vi.fn(async () => undefined);
  createGain() {
    const g = { connect: (n: unknown) => n, gain: new Param() };
    this.gains.push(g);
    return g;
  }
  createDynamicsCompressor() {
    const p = () => ({ value: 0 });
    return {
      connect: (n: unknown) => n,
      threshold: p(),
      knee: p(),
      ratio: p(),
      attack: p(),
      release: p(),
    };
  }
  createBufferSource() {
    const rec = { id: this.sources.length, at: null as number | null, stopped: false };
    this.sources.push(rec);
    return {
      connect: (n: unknown) => n,
      buffer: null as unknown,
      detune: { value: 0 },
      loop: false,
      onended: null as unknown,
      start: (t?: number) => {
        rec.at = t ?? this.currentTime;
      },
      stop: () => {
        rec.stopped = true;
      },
    };
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: () => undefined };
  }
}

async function running(): Promise<{ ctx: Ctx; e: AudioEngine }> {
  const ctx = new Ctx();
  const e = new AudioEngine(() => ctx as unknown as AudioContext);
  e.unlock();
  await Promise.resolve();
  await Promise.resolve();
  return { ctx, e };
}

const peak = (id: AnySfxId): number =>
  synthesize(id, 48_000).reduce((m, x) => Math.max(m, Math.abs(x)), 0);

/** RMS of what a first-order high-pass at `hz` lets through: what a phone speaker plays. */
function rmsAbove(id: AnySfxId, hz: number): number {
  const rate = 48_000;
  const x = synthesize(id, rate);
  const a = 1 / (1 + (2 * Math.PI * hz) / rate);
  let y = 0;
  let prev = 0;
  let sum = 0;
  for (const v of x) {
    y = a * (y + v - prev);
    prev = v;
    sum += y * y;
  }
  return Math.sqrt(sum / Math.max(1, x.length));
}

describe('M5 (D400): the auction countdown is a state cue', () => {
  it('«Без анімацій» plays the tick and the bids; «Швидкі» do not cut them', async () => {
    expect(isStateCue('sfx.auction.tick')).toBe(true);
    expect(isStateCue('sfx.auction.bid')).toBe(true);
    const { ctx, e } = await running();
    e.setMode('none');
    e.play('sfx.auction.tick');
    e.play('sfx.auction.bid');
    expect(e.playing).toEqual(['sfx.auction.tick', 'sfx.auction.bid']);
    e.setMode('fast');
    e.play('sfx.auction.tick');
    expect(ctx.sources.at(-1)?.stopped).toBe(false);
  });
});

describe('M4 (D398): an auction that opens is heard by the players', () => {
  const opened = {
    type: 'AUCTION_OPENED',
    payload: { cell: 3, reason: 'declined', minBid: 50, maxBid: null },
  } as unknown as GameEvent;
  it('a seated viewer hears its own cue, a state cue; a spectator hears nothing', () => {
    expect(viewerCue(opened, 1, null)).toBe('sfx.island.auction');
    expect(viewerCue(opened, null, null)).toBeNull();
    expect(viewerCue(opened, 1, null, false)).toBeNull();
    expect(isStateCue('sfx.island.auction')).toBe(true);
    expect(peak('sfx.island.auction')).toBeGreaterThan(0.2);
  });
});

describe('M3, L3 (D397): money from me', () => {
  it('is no longer far under the money to me', () => {
    expect(peak('sfx.island.coins.out')).toBeGreaterThanOrEqual(peak('sfx.island.coins.in') * 0.7);
  });

  it('starts after a landing of the same moment, and after money to me', async () => {
    const { ctx, e } = await running();
    e.play('sfx.island.land');
    e.play('sfx.island.coins.out');
    expect(ctx.sources[1]?.at).toBeCloseTo(10.09, 5);
    ctx.currentTime = 20;
    e.play('sfx.island.coins.in');
    e.play('sfx.island.coins.out');
    expect(ctx.sources[3]?.at).toBeCloseTo(20.15, 5);
    ctx.currentTime = 30;
    e.play('sfx.island.coins.out');
    expect(ctx.sources[4]?.at).toBe(30);
  });
});

describe('L1 (D400): switching the sound off during a duck', () => {
  it('drops the duck, so the music bus stays at the new level', async () => {
    const { ctx, e } = await running();
    const on: SoundSettings = { on: true, effects: 100, music: 50, vibration: false };
    e.setSettings(on);
    const music = ctx.gains[0];
    e.play('sfx.win');
    e.setSettings({ ...on, on: false });
    expect(music?.gain.calls.at(-1)).toBe('cancel');
    expect(music?.gain.value).toBe(0);
  });
});

describe('L5 (D400): the debt reaches a phone speaker', () => {
  it('above 500 Hz it is within 6 dB of «Твій хід»', () => {
    expect(rmsAbove('sfx.island.debt', 500)).toBeGreaterThanOrEqual(
      rmsAbove('sfx.island.turn', 500) * 0.5,
    );
  });
});

describe('M1, M2 (D396, D399): screens', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('the banner of a turn already rung in a hidden tab shows without a second bell', () => {
    const play = vi.spyOn(audio(), 'play').mockImplementation(() => undefined);
    let heard = true;
    const take = (): boolean => {
      const h = heard;
      heard = false;
      return h;
    };
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TurnBanner own={1} heard={take} />
        </I18nProvider>,
      ),
    );
    expect(play).not.toHaveBeenCalledWith('sfx.island.turn');
    expect(host.querySelector('[data-testid="turn-banner"]')).not.toBeNull();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TurnBanner own={2} heard={take} />
        </I18nProvider>,
      ),
    );
    expect(play).toHaveBeenCalledWith('sfx.island.turn');
  });

  it('the role pick, where a match starts, is heard at once', () => {
    const play = vi.spyOn(audio(), 'play').mockImplementation(() => undefined);
    const config = {
      roles: {
        builder: { id: 'builder', upgradeDiscountBp: 1500 },
        traveler: { id: 'traveler', passStartExtra: 30 },
      },
    } as unknown as Config;
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <RolePick
            roles={['builder', 'traveler']}
            config={config}
            busy={false}
            newcomerRoom={false}
            skin={null}
            deadline={null}
            onPick={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    expect(play).toHaveBeenCalledWith('sfx.island.join');
  });

  it('another player pressing «Реванш» is heard; the own vote is not', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(audio(), 'play').mockImplementation(() => undefined);
    const config = {
      board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
      groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
      infra: { price: 200, rentByCount: [25, 50, 100, 200] },
      jailFine: 50,
      redeemFeeBp: 1000,
      upgradeSaleBp: 5000,
      groupRentMultiplier: 2,
    } as unknown as Config;
    const seat = (n: number) => ({
      seat: n,
      cash: 100,
      jailPasses: 0,
      role: null,
      status: 'active',
    });
    const state = {
      status: 'finished',
      seats: [seat(0), seat(1)],
      cells: [
        { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
        { index: 1, owner: 0, level: 0, mortgage: null, builtAtGlobalTurn: null },
      ],
      result: { ranking: [0, 1] },
    } as unknown as State;
    const render = (ready: (0 | 1)[]): void =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <Results
              state={state}
              config={config}
              you={1}
              onLeave={() => {}}
              mode="none"
              rematch={{ type: 'rematch', ready, of: 2, msLeft: 40_000 }}
              voters={[0, 1]}
              onRematch={() => {}}
            />
          </I18nProvider>,
        ),
      );
    render([1]);
    const joins = (): number => play.mock.calls.filter(([id]) => id === 'sfx.island.join').length;
    expect(joins()).toBe(0);
    render([1, 0]);
    expect(joins()).toBe(1);
    vi.useRealTimers();
  });
});
