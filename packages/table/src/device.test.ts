import { createBot, isLegal, legalOptions, pendingDecisions, type Rng } from '@rollisle/bots';
import { project, type SeatId } from '@rollisle/engine';
import { ServerMessage, type ClientIntent } from '@rollisle/protocol';
import { CHALLENGES } from '@rollisle/protocol/challenges';
import { describe, expect, it, vi } from 'vitest';
import { deviceRng } from './device-rng.ts';
import { DeviceTable, savedMatch, type DeviceSave, type DeviceSetup } from './device.ts';

/** mulberry32: a repeatable source for tests. */
function seeded(seed: number): Rng {
  let a = seed;
  return {
    int(n: number): number {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) % n;
    },
  };
}

class World {
  readonly inbox: ServerMessage[] = [];
  readonly saves: (DeviceSave | null)[] = [];
  now = 1_000_000;
  private wake: { fn: () => void; at: number } | null = null;
  private id = 0;
  /** This many next messages throw. */
  failSends = 0;
  lastAct: ClientIntent['type'] | null = null;
  readonly rng: Rng;
  table!: DeviceTable;

  constructor(seed: number) {
    this.rng = seeded(seed);
  }

  private host(): Parameters<typeof DeviceTable.start>[0] {
    return {
      rng: this.rng,
      now: () => this.now,
      schedule: (fn, ms) => {
        const w = { fn, at: this.now + ms };
        this.wake = w;
        return () => {
          if (this.wake === w) this.wake = null;
        };
      },
      newId: () => `00000000-0000-4000-8000-${String(this.id++).padStart(12, '0')}`,
      send: (msg) => {
        if (this.failSends > 0) {
          this.failSends -= 1;
          throw new Error('send failed');
        }
        // What the screen gets must be what a room may send.
        this.inbox.push(ServerMessage.parse(JSON.parse(JSON.stringify(msg))));
      },
      save: (m) => this.saves.push(m),
    };
  }

  start(setup: DeviceSetup): this {
    this.table = DeviceTable.start(this.host(), setup, 'skin.neutral');
    return this;
  }

  resume(save: DeviceSave): this {
    this.table = DeviceTable.resume(this.host(), save);
    return this;
  }

  get waits(): boolean {
    return this.wake !== null;
  }

  /** Lets the next planned step happen. */
  tick(): void {
    const w = this.wake;
    if (w === null) throw new Error('nothing planned');
    this.wake = null;
    this.now = Math.max(this.now, w.at);
    w.fn();
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> {
    const m = this.inbox.filter((x) => x.type === type).at(-1);
    if (m === undefined) throw new Error(`no ${type}`);
    return m as Extract<ServerMessage, { type: T }>;
  }

  get saved(): DeviceSave | null {
    return savedMatch(JSON.parse(JSON.stringify(this.saves.at(-1) ?? null)));
  }

  act(action: ClientIntent): void {
    this.lastAct = action.type;
    this.table.act({ clientActionId: crypto.randomUUID(), seatId: this.you, action });
  }

  get you(): SeatId {
    return this.last('welcome').seat as SeatId;
  }

  /** The person's next move, as the easy bot would play it; false when the table waits for others. */
  personMoves(): boolean {
    const save = this.saves.at(-1) ?? null;
    if (save === null) return false;
    const { state } = save;
    const d = pendingDecisions(state).find((p) => p.seat === this.you);
    if (d === undefined) return false;
    const legal = legalOptions(state, this.you, d.decision);
    const move = createBot('easy').decide({
      view: project(state, { kind: 'seat', seat: this.you }),
      config: state.config,
      seat: this.you,
      decision: d.decision,
      legal,
      isLegal: (x) => isLegal(state, this.you, x),
      table: { humans: [this.you], newcomers: [] },
      rng: this.rng,
    });
    // A repeated offer is the room's to refuse; this person makes none.
    const offers = move.type === 'TRADE_OFFER' || move.type === 'TRADE_COUNTER';
    this.act(offers ? (legal[0] as ClientIntent) : move);
    return true;
  }

  play(until: () => boolean): void {
    for (let i = 0; i < 20_000 && !until(); i++) if (!this.personMoves()) this.tick();
    if (!until()) throw new Error('did not get there');
  }

  get finished(): boolean {
    return this.last('state').state.status === 'finished';
  }
}

// Whole matches: seconds alone, longer beside other suites.
describe('match on the device (З980)', { timeout: 30_000 }, () => {
  it.each([
    [1, { kind: 'solo', seats: 2, limitMin: 15, level: 'easy' }],
    [2, { kind: 'solo', seats: 4, limitMin: 20, level: 'medium' }],
    [3, { kind: 'solo', seats: 5, limitMin: 20, level: 'expert' }],
  ] as const)('seed %i: a whole match to its end: %j', (seed, setup) => {
    const w = new World(seed).start(setup);
    w.play(() => w.finished);
    expect(w.last('state').state.seats).toHaveLength(setup.seats);
    expect(w.inbox.some((m) => m.type === 'rejected')).toBe(false);
    expect(w.saved).toBeNull();
    expect(w.saves.at(-1)).toBeNull();
    expect(w.waits).toBe(false);
  });

  it('expert bots tell their characters; the person is no bot', () => {
    const w = new World(4).start({ kind: 'solo', seats: 4, level: 'expert' });
    const { you } = w;
    expect(w.last('botStyles').seats.map((x) => x.seat)).not.toContain(you);
    expect(w.last('botStyles').seats).toHaveLength(3);
    expect(w.last('presence').seats.find((x) => x.seat === you)?.control).toBe('human');
  });

  it('waits for the person without a deadline', () => {
    const w = new World(5).start({ kind: 'solo', seats: 3, level: 'easy' });
    const mine = (): boolean =>
      pendingDecisions((w.saves.at(-1) as DeviceSave).state).some((p) => p.seat === w.you);
    w.play(() => w.last('state').state.status === 'playing' && mine() && !w.waits);
    expect(w.last('timers').deadlines).toEqual([]);
  });

  it.each(CHALLENGES.map((c) => [c.id, c] as const))('challenge %s: laid as in a room', (id, c) => {
    const w = new World(6).start({ kind: 'challenge', id });
    const { state } = w.last('state');
    expect(w.you).toBe(0);
    expect(state).toMatchObject({ status: 'playing', round: 1, turn: { seat: 0 } });
    expect(state.seats.map((s) => [s.role, s.cash])).toEqual(
      [c.you, ...c.rivals].map((s) => [s.role, s.cash]),
    );
  });

  it('goes on from what was saved, with its last events', () => {
    const w = new World(7).start({ kind: 'solo', seats: 4, limitMin: 20, level: 'easy' });
    w.play(() => w.last('state').state.round >= 3);
    const save = w.saved as DeviceSave;
    w.table.close();
    const next = new World(8).resume(save);
    expect(next.last('state')).toEqual(w.last('state'));
    expect(next.last('welcome')).toEqual(w.last('welcome'));
    expect(next.last('history').batches.length).toBeGreaterThan(0);
    expect(next.last('timers').clockMs).toBe(save.timers.clockMs);
    next.play(() => next.finished);
    expect(next.saved).toBeNull();
  });

  it('does not go on from other rules, a finished match or nonsense', () => {
    const save = new World(9).start({ kind: 'solo', seats: 2, level: 'easy' }).saved as DeviceSave;
    expect(savedMatch({ ...save, engine: '0.0.0' })).toBeNull();
    expect(savedMatch({ ...save, state: { ...save.state, status: 'finished' } })).toBeNull();
    for (const x of [null, undefined, 1, 'x', {}, { v: 1 }]) expect(savedMatch(x)).toBeNull();
    const broken = { ...save, state: { ...save.state, seats: 'x' } } as unknown as DeviceSave;
    const w = new World(9);
    expect(() => w.resume(broken)).toThrow();
    expect(w.inbox).toEqual([]);
  });

  it('stands while the tab is hidden: nothing moves and the clock is not charged', () => {
    const w = new World(10).start({ kind: 'solo', seats: 4, level: 'easy' });
    w.play(() => w.last('state').state.round >= 2 && w.waits);
    w.table.seat({ type: 'presence', state: 'background' });
    expect(w.last('notice').notice.kind).toBe('soloPause');
    expect(w.waits).toBe(false);
    const { clockMs } = w.last('timers');
    w.now += 3_600_000;
    w.table.seat({ type: 'presence', state: 'foreground' });
    expect(w.last('notice').notice.kind).toBe('resumed');
    expect(w.last('timers').clockMs).toBe(clockMs);
    w.play(() => w.last('state').state.round >= 3);
  });

  it('ends when the person gives up', () => {
    const w = new World(11).start({ kind: 'solo', seats: 4, level: 'easy' });
    w.play(() => w.last('state').state.round >= 2);
    w.act({ type: 'FORFEIT' });
    if (!w.finished) w.tick();
    expect(w.finished).toBe(true);
    expect(w.saves.at(-1)).toBeNull();
  });

  it('refuses what a room refuses, and answers a repeated id once', () => {
    const w = new World(12).start({ kind: 'solo', seats: 3, level: 'easy' });
    w.table.act({ clientActionId: crypto.randomUUID(), seatId: w.you, action: { type: 'NO' } });
    expect(w.last('rejected').code).toBe('INVALID_MESSAGE');
    const other = ((w.you + 1) % 3) as SeatId;
    w.table.act({
      clientActionId: crypto.randomUUID(),
      seatId: other,
      action: { type: 'END_TURN' },
    });
    expect(w.last('rejected').code).toBe('NOT_YOUR_SEAT');
    const role = w.saved?.state.rolePick?.offers[w.you]?.[0];
    if (role === undefined) throw new Error('no role offered');
    const once = {
      clientActionId: crypto.randomUUID(),
      seatId: w.you,
      action: { type: 'PICK_ROLE', role },
    };
    w.table.act(once);
    const { seq } = w.last('accepted');
    w.table.act(once);
    expect(w.last('accepted').seq).toBe(seq);
  });

  it('after close nothing is sent, saved or planned', () => {
    const w = new World(13).start({ kind: 'solo', seats: 3, level: 'easy' });
    w.table.close();
    const [sent, saves] = [w.inbox.length, w.saves.length];
    w.act({ type: 'FORFEIT' });
    w.table.seat({ type: 'presence', state: 'background' });
    expect([w.inbox.length, w.saves.length, w.waits]).toEqual([sent, saves, false]);
  });

  it('the time the device slept is a pause, not play', () => {
    const w = new World(14).start({ kind: 'solo', seats: 4, limitMin: 20, level: 'easy' });
    w.play(() => {
      const mine = pendingDecisions((w.saves.at(-1) as DeviceSave).state).find(
        (d) => d.seat === w.you,
      );
      return mine?.decision.kind === 'turn' && mine.decision.phase === 'awaitBuy';
    });
    w.act({ type: 'DECLINE_BUY' });
    expect(w.last('timers').deadlines.map((d) => d.scope)).toContain('auction');
    const { clockMs } = w.last('timers');
    w.now += 3 * 3_600_000;
    w.tick();
    while (w.last('timers').deadlines.some((d) => d.scope === 'auction')) w.tick();
    expect(w.last('timers').clockMs - clockMs).toBeLessThan(120_000);
    expect(w.last('state').state.status).toBe('playing');
  });

  it('after an own purchase the turn ends in 2 s, not after what played before it (D267)', () => {
    const w = new World(1).start({ kind: 'solo', seats: 2, limitMin: 20, level: 'easy' });
    const left: number[] = [];
    w.play(() => {
      const auto = w.last('timers').deadlines.find((d) => d.auto === true);
      if (w.lastAct === 'BUY' && auto !== undefined) left.push(auto.msLeft);
      w.lastAct = null;
      return left.length >= 3;
    });
    expect(left).toEqual([2000, 2000, 2000]);
  });

  it('an error inside is an answer, and the match goes on', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const w = new World(1).start({ kind: 'solo', seats: 2, limitMin: 20, level: 'easy' });
    w.play(() => w.waits && w.last('state').state.round >= 2);
    w.failSends = 1;
    w.table.act({ clientActionId: 'x' });
    expect(w.last('rejected').code).toBe('INTERNAL_ERROR');
    w.failSends = 1;
    w.play(() => w.failSends === 0);
    expect(w.waits).toBe(true);
    w.play(() => w.finished);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});

it('deviceRng: in range, every value about as likely', () => {
  const counts = new Array<number>(6).fill(0);
  for (let i = 0; i < 60_000; i++) {
    const x = deviceRng.int(6);
    counts[x] = (counts[x] ?? 0) + 1;
  }
  // χ² with 5 degrees of freedom: 35 is passed by chance less than twice in a million runs.
  const chi = counts.reduce((sum, c) => sum + (c - 10_000) ** 2 / 10_000, 0);
  expect(chi).toBeLessThan(35);
  for (const n of [0, -1, 1.5, 2 ** 33]) expect(() => deviceRng.int(n)).toThrow(RangeError);
});
