/** Spec §25 З1020: the challenge of a day on the device is the same for everyone and survives a reload. */
import { createBot, legalOptions, pendingDecisions, runMatch } from '@rollisle/bots';
import type { MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import { CHALLENGE_YOU, layChallenge } from '@rollisle/protocol/challenges';
import { dailyDice, dailyTable } from '@rollisle/protocol/daily';
import type { DayId } from '@rollisle/protocol/day';
import { describe, expect, it } from 'vitest';
import { DeviceTable, savedMatch, type DeviceHost, type DeviceSave } from './device.ts';

const YOU: SeatId = CHALLENGE_YOU;
/** What the person does with their options, the safe default first. */
type Way = (options: readonly ClientIntent[]) => ClientIntent;
const first: Way = (o) => o[0] as ClientIntent;
const last: Way = (o) => o.at(-1) as ClientIntent;

/** The part of a message the test reads. */
interface Sent {
  readonly type: string;
  readonly events?: readonly { readonly type: string; readonly payload?: unknown }[];
}

/** Plays one day on a device whose own randomness must never be asked. */
class Device {
  save: DeviceSave | null = null;
  /** Dice of every roll: `round:seat:roll of the turn`. */
  readonly rolls = new Map<string, string>();
  private now = 1_000_000;
  private wake: { fn: () => void; at: number } | null = null;
  private id = 0;
  private table!: DeviceTable;
  private readonly host: DeviceHost = {
    rng: {
      int: () => {
        throw new Error('the device drew by itself');
      },
    },
    now: () => this.now,
    schedule: (fn, ms) => {
      const w = { fn, at: this.now + ms };
      this.wake = w;
      return () => {
        if (this.wake === w) this.wake = null;
      };
    },
    newId: () => `00000000-0000-4000-8000-${String(this.id++).padStart(12, '0')}`,
    send: (m) => this.note(m as unknown as Sent),
    save: (m) => {
      this.save = m;
    },
  };

  private note(m: Sent): void {
    for (const e of m.type === 'events' ? (m.events ?? []) : []) {
      if (e.type !== 'DICE_ROLLED') continue;
      const { seat, dice } = e.payload as { seat: number; dice: readonly number[] };
      const round = this.save?.state.round ?? 0;
      const before = [...this.rolls.keys()].filter((k) => k.startsWith(`${round}:${seat}:`));
      this.rolls.set(`${round}:${seat}:${before.length}`, dice.join('-'));
    }
  }

  start(day: DayId): this {
    this.table = DeviceTable.start(this.host, { kind: 'daily', day }, 'skin.neutral');
    return this;
  }

  resume(save: DeviceSave): this {
    this.now = 5_000_000;
    this.table = DeviceTable.resume(this.host, save);
    return this;
  }

  /** Until this round, or until the person is out. */
  play(way: Way, round: number): this {
    for (let i = 0; i < 20_000; i++) {
      const state = this.save?.state;
      if (state === undefined || state.round >= round) return this;
      const d = pendingDecisions(state).find((p) => p.seat === YOU);
      if (d !== undefined) {
        const action = way(legalOptions(state, YOU, d.decision));
        this.table.act({ clientActionId: this.host.newId(), seatId: YOU, action });
        continue;
      }
      const w = this.wake;
      if (w === null) throw new Error('nothing planned');
      this.wake = null;
      this.now = Math.max(this.now, w.at);
      w.fn();
    }
    throw new Error('did not get there');
  }
}

const DAY: DayId = '2026-12-31';

describe('the challenge of a day (З1020)', () => {
  it('starts from the table of its date, the person first', () => {
    const c = dailyTable(DAY);
    const state = new Device().start(DAY).save?.state as MatchState;
    expect(state).toMatchObject({ status: 'playing', round: 1, turn: { seat: 0 } });
    expect(state.seats.map((s) => [s.role, s.cash])).toEqual(
      [c.you, ...c.rivals].map((s) => [s.role, s.cash]),
    );
  });

  it('two people who play differently throw the same dice', () => {
    const a = new Device().start(DAY).play(first, 5);
    const b = new Device().start(DAY).play(last, 5);
    expect(a.save?.state).not.toEqual(b.save?.state);
    const both = [...a.rolls].filter(([k]) => b.rolls.has(k));
    expect(both.length).toBeGreaterThanOrEqual(8);
    for (const [k, dice] of both) expect(b.rolls.get(k), k).toBe(dice);
    const other = new Device().start('2027-01-01').play(first, 5);
    expect([...other.rolls]).not.toEqual([...a.rolls]);
  });

  it('a reload changes nothing of what comes next', () => {
    const whole = new Device().start(DAY).play(first, 6);
    const half = new Device().start(DAY).play(first, 3).save;
    const again = savedMatch(JSON.parse(JSON.stringify(half))) as DeviceSave;
    expect(again).toMatchObject({ v: 3, setup: { kind: 'daily', day: DAY } });
    expect(savedMatch({ ...again, draw: 'of another calendar' })).toBeNull();
    const next = new Device().resume(again).play(first, 6);
    expect(next.save?.state.cells).toEqual(whole.save?.state.cells);
    expect(next.save?.state.seats).toEqual(whole.save?.state.seats);
  });

  it('is the match the simulator judged the day by: the same cards and dice', () => {
    const c = dailyTable(DAY);
    const run = runMatch(
      {
        players: 1 + c.rivals.length,
        limitMin: 90,
        bots: [
          { level: 'easy', decide: (i) => first(i.legal) },
          ...c.rivals.map(() => createBot(c.bots)),
        ],
        roles: [c.you.role, ...c.rivals.map((r) => r.role)],
        table: { humans: [YOU], newcomers: [] },
        tempo: 'noTimers',
        lay: (s) => layChallenge(s, c),
        stop: (s) => s.round >= 4,
      },
      dailyDice(DAY),
    );
    const start = run.journal[0];
    const device = new Device().start(DAY);
    expect(start?.type === 'SYS_START' && start.deckOrder).toEqual(
      device.save?.state.deck.drawPile,
    );
    device.play(first, 4);
    const rolled = run.journal.flatMap((a) => (a.type === 'ROLL' && a.by === YOU ? [a.dice] : []));
    const own = [...device.rolls].filter(([k]) => k.split(':')[1] === String(YOU));
    expect(own.map(([, dice]) => dice)).toEqual(rolled.map((d) => d.join('-')));
  });
});
