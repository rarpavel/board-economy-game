/**
 * D265 (re-audit r3 UI 3 H1): a bot's delay counts from the end of the clients' playback of others' turns, not from
 * the D236 window, which keeps starting the people's step timers.
 */
import type { DomainEvent } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers, animationMs, botAnimationMs } from './timers.ts';

const ev = (type: string): DomainEvent => ({ type }) as unknown as DomainEvent;

describe('bot pace (D265)', () => {
  it('a roll and a change of turn play shorter for a bot than the D236 window; a card keeps its time', () => {
    const roll = [ev('DICE_ROLLED')];
    const turn = [ev('TURN_STARTED')];
    const card = [ev('CARD_DRAWN')];
    expect(botAnimationMs(roll)).toBe(2000);
    expect(animationMs(roll)).toBe(4000);
    expect(botAnimationMs(turn)).toBe(700);
    expect(animationMs(turn)).toBe(2000);
    expect(botAnimationMs(card)).toBe(animationMs(card));
  });

  it('bots may act before the people’s step timer starts; both windows grow from the same moment', () => {
    const rng = seededRng(3);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    const now = 1_000_000;
    const t = new RoomTimers(setup.settings, now, setup.timing);
    t.sync(m.state, now, [ev('TURN_STARTED'), ev('DICE_ROLLED')], 500);
    expect(t.animationEndsAt).toBe(now + 6000 + 500);
    expect(t.botsMayActAt).toBe(now + 2700 + 500);
    t.restartDecisions(now + 10);
    expect(t.botsMayActAt).toBe(0);
  });

  it('bot turns in a row do not pile up the D236 window: it ends 4 s after the last roll starts playing', () => {
    const rng = seededRng(3);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    let now = 1_000_000;
    const t = new RoomTimers(setup.settings, now, setup.timing);
    for (let turn = 0; turn < 5; turn++) {
      t.sync(m.state, now, [ev('TURN_STARTED')]);
      now = t.botsMayActAt + 700; // the routine delay (D133)
      t.sync(m.state, now, [ev('DICE_ROLLED')]);
      expect(t.animationEndsAt).toBe(now + 4000);
      now = t.botsMayActAt + 700;
    }
  });
});
