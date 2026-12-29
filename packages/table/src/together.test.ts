/** Spec §25 З1000: several people on one device, who pass it round. */
import { createBot, isLegal, legalOptions, pendingDecisions, type Rng } from '@rollisle/bots';
import { project, type MatchState, type SeatId } from '@rollisle/engine';
import { ServerMessage, type ClientIntent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { DeviceTable, savedMatch, type DeviceSave, type TableAsk } from './device.ts';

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

const NAMES = ['Оля', 'Тарас', 'Ірина', 'Лев', 'Мія'];

class Party {
  /** The newest message of each type. */
  private readonly newest = new Map<string, ServerMessage>();
  readonly passes: Extract<TableAsk, { kind: 'pass' }>[] = [];
  private save: DeviceSave | null = null;
  over = false;
  ask: TableAsk | null = null;
  now = 1_000_000;
  wake: { fn: () => void; at: number } | null = null;
  private id = 0;
  private readonly rng: Rng;
  private readonly bot = createBot('easy');
  table: DeviceTable;

  constructor(seed: number, people: number, bots: number, from?: DeviceSave, limitMin = 15) {
    this.rng = seeded(seed);
    const host: Parameters<typeof DeviceTable.start>[0] = {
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
      send: (msg) => this.newest.set(msg.type, ServerMessage.parse(msg)),
      save: (m) => {
        if (m === null) this.over = true;
        else this.save = m;
      },
      ask: (a) => {
        this.ask = a;
        if (a?.kind === 'pass') this.passes.push(a);
      },
    };
    this.table =
      from === undefined
        ? DeviceTable.start(
            host,
            { kind: 'together', names: NAMES.slice(0, people), bots, limitMin, level: 'easy' },
            'skin.neutral',
          )
        : DeviceTable.resume(host, from);
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> {
    const m = this.newest.get(type);
    if (m === undefined) throw new Error(`no ${type}`);
    return m as Extract<ServerMessage, { type: T }>;
  }

  get saved(): DeviceSave {
    if (this.save === null) throw new Error('nothing saved');
    return this.save;
  }

  /** The whole match, as the device keeps it. */
  get truth(): MatchState {
    return this.saved.state;
  }

  get holder(): SeatId | null {
    return this.last('welcome').seat as SeatId | null;
  }

  get finished(): boolean {
    return this.last('state').state.status === 'finished';
  }

  act(seatId: SeatId, action: ClientIntent): void {
    this.table.act({ clientActionId: crypto.randomUUID(), seatId, action });
  }

  /** What the easy bot would do in the seat's place, or null when the match does not wait for it. */
  plan(seat: SeatId): ClientIntent | null {
    const { truth } = this;
    const d = pendingDecisions(truth).find((p) => p.seat === seat);
    if (d === undefined) return null;
    return this.bot.decide({
      view: project(truth, { kind: 'seat', seat }),
      config: truth.config,
      seat,
      decision: d.decision,
      legal: legalOptions(truth, seat, d.decision),
      isLegal: (x) => isLegal(truth, seat, x),
      table: { humans: this.table.people, newcomers: [] },
      rng: this.rng,
    });
  }

  step(): void {
    const { ask } = this;
    // People think: that is what the match clock counts.
    this.now += 5_000;
    if (ask?.kind === 'pass') return this.table.takeDevice(ask.to);
    if (ask?.kind === 'auction') {
      for (const seat of this.table.people) {
        const move = this.plan(seat);
        if (move?.type === 'BID') return this.act(seat, move);
      }
      const persons = pendingDecisions(this.truth).some((p) => this.table.people.includes(p.seat));
      if (persons) return this.table.noMoreBids();
    } else if (this.holder !== null) {
      const move = this.plan(this.holder);
      if (move !== null) {
        const seq = this.truth.seq;
        this.act(this.holder, move);
        // The room's wait before a repeated offer (D231): this person plays on instead.
        if (!this.over && this.truth.seq === seq) this.act(this.holder, this.basic(this.holder));
        return;
      }
    }
    const w = this.wake;
    if (w === null) throw new Error('the match stands');
    this.wake = null;
    this.now = Math.max(this.now, w.at);
    w.fn();
  }

  basic(seat: SeatId): ClientIntent {
    const d = pendingDecisions(this.truth).find((p) => p.seat === seat);
    const move = d === undefined ? undefined : legalOptions(this.truth, seat, d.decision)[0];
    if (move === undefined) throw new Error('nothing to do');
    return move;
  }

  play(until: (p: this) => boolean): this {
    for (let i = 0; i < 30_000 && !until(this); i++) this.step();
    if (!until(this)) throw new Error('did not get there');
    return this;
  }
}

const top = (p: Party) => p.truth.interrupts.at(-1);

describe('several people on one device (З1000)', { timeout: 60_000 }, () => {
  it.each([
    [1, 2, 0],
    [2, 2, 2],
    [3, 4, 0],
    [4, 5, 0],
    [5, 3, 2],
  ])('seed %i: %i people and %i bots play to the end', (seed, people, bots) => {
    const p = new Party(seed, people, bots);
    expect(p.last('state').state.seats).toHaveLength(people + bots);
    p.play(() => {
      // The public view never holds what one person alone may see.
      if (p.holder === null && !p.finished) {
        const { trades, rolePick } = p.last('state').state;
        expect(trades).toEqual({});
        expect(rolePick?.offers ?? {}).toEqual({});
      }
      return p.finished;
    });
    expect(p.over).toBe(true);
    expect(p.ask).toBeNull();
    expect(p.holder).toBeNull();
    expect(p.wake).toBeNull();
  });

  it('roles go round once, and whoever moves first already has the device', () => {
    const p = new Party(6, 4, 0).play((p) => p.last('state').state.status === 'playing');
    expect(p.passes.map((x) => [x.to, x.why])).toEqual([
      [3, 'role'],
      [2, 'role'],
      [1, 'role'],
      [0, 'role'],
    ]);
    expect(p.holder).toBe(0);
    expect(p.ask).toBeNull();
  });

  it('while the device is passed on, nothing moves, shows or counts', () => {
    const p = new Party(7, 2, 1).play(
      (p) => p.last('state').state.status === 'playing' && p.ask?.kind === 'pass',
    );
    const { ask } = p;
    if (ask?.kind !== 'pass') throw new Error('no pass');
    expect(ask.why).toBe('turn');
    expect(p.holder).toBeNull();
    expect(p.wake).toBeNull();
    const { clockMs } = p.last('timers');
    const { seq } = p.truth;
    p.act(ask.to, p.basic(ask.to));
    expect(p.last('rejected').code).toBe('NOT_YOUR_SEAT');
    p.table.takeDevice(p.table.people.find((s) => s !== ask.to) as SeatId);
    expect(p.holder).toBeNull();
    p.now += 3_600_000;
    // The tab goes away and comes back: still nobody has taken it.
    p.table.seat({ type: 'presence', state: 'background' });
    p.table.seat({ type: 'presence', state: 'foreground' });
    expect(p.wake).toBeNull();
    p.table.takeDevice(ask.to);
    expect(p.holder).toBe(ask.to);
    expect(p.last('timers').clockMs).toBe(clockMs);
    expect(p.truth.seq).toBe(seq);
  });

  it('an auction is open to everyone at once, waits for them and gives the device back', () => {
    const p = new Party(8, 3, 0).play(
      (p) => p.holder !== null && p.truth.turn?.phase === 'awaitBuy',
    );
    const seller = p.holder as SeatId;
    p.act(seller, { type: 'DECLINE_BUY' });
    expect(p.ask).toEqual({ kind: 'auction', open: true });
    expect(p.holder).toBeNull();
    // No time runs out on people who talk it over, and the match clock does not count it.
    expect(p.last('timers').deadlines).toEqual([]);
    const { clockMs } = p.last('timers');
    p.now += 600_000;
    p.wake?.fn();
    expect(p.ask).toEqual({ kind: 'auction', open: true });
    const other = p.table.people.find((s) => s !== seller) as SeatId;
    const au = top(p);
    if (au?.kind !== 'auction') throw new Error('no auction');
    p.act(other, { type: 'BID', amount: au.minBid, expectedHigh: null });
    expect(p.last('accepted')).toBeDefined();
    // Only bids there: nobody ends the turn of the one who had the device.
    p.act(seller, { type: 'FORFEIT' });
    expect(p.last('rejected').code).toBe('NOT_YOUR_SEAT');
    p.table.noMoreBids();
    expect(p.truth.cells[au.cell]?.owner).toBe(other);
    expect(p.last('timers').clockMs - clockMs).toBeLessThan(1000);
    expect(p.ask).toBeNull();
    expect(p.holder).toBe(seller);
  });

  it('after «Більше ніхто» the bots go on alone: the table says nobody of the people bids now', () => {
    let seen = 0;
    for (let seed = 1; seed < 30 && seen === 0; seed++) {
      const p = new Party(seed, 2, 3).play((q) => q.over || q.ask?.kind === 'auction');
      if (p.ask?.kind !== 'auction') continue;
      const au = top(p);
      p.table.noMoreBids();
      const after = top(p);
      if (after?.kind !== 'auction' || after.cell !== (au?.kind === 'auction' ? au.cell : -1))
        continue;
      seen++;
      expect(p.ask).toEqual({ kind: 'auction', open: false });
      const { interrupts } = p.truth;
      p.table.noMoreBids();
      expect(p.truth.interrupts).toEqual(interrupts);
    }
    expect(seen).toBe(1);
  });

  it('only the auctioneer may ask who has passed', () => {
    let asked = 0;
    for (let seed = 20; seed < 40 && asked === 0; seed++) {
      const p = new Party(seed, 3, 2);
      p.play((q) => {
        if (q.ask?.kind === 'auction')
          for (const seat of q.table.people) {
            const passed = q.table.passedFor(seat);
            const may = q.truth.seats[seat]?.role === 'auctioneer';
            const au = top(q);
            expect(passed).toEqual(may && au?.kind === 'auction' ? au.passed : null);
            if (may) asked += 1;
          }
        else for (const seat of q.table.people) expect(q.table.passedFor(seat)).toBeNull();
        return q.finished;
      });
    }
    expect(asked).toBeGreaterThan(0);
  });

  it('an offer to another person goes to them and back, and does not run out', () => {
    const p = new Party(9, 2, 0).play((p) => {
      const { cells, turn } = p.truth;
      return (
        p.holder !== null &&
        turn?.seat === p.holder &&
        turn.phase !== 'awaitBuy' &&
        p.truth.interrupts.length === 0 &&
        cells.some((c) => c.owner !== null && c.owner !== p.holder)
      );
    });
    const from = p.holder as SeatId;
    const to = (1 - from) as SeatId;
    const cell = p.truth.cells.find((c) => c.owner === to)?.index as number;
    const offers = Array.from({ length: 60 }, (_, i): ClientIntent => ({
      type: 'TRADE_OFFER',
      to,
      give: { cash: 10 * (i + 1), cells: [], jailPass: 0 },
      get: { cash: 0, cells: [cell], jailPass: 0 },
    }));
    const offered = offers.find((x) => isLegal(p.truth, from, x));
    if (offered === undefined) throw new Error('no fair price');
    p.act(from, offered);
    expect(p.ask).toEqual({ kind: 'pass', to, why: 'trade', from });
    expect(p.last('state').state.trades).toEqual({});
    p.table.takeDevice(to);
    const offer = Object.values(p.last('state').state.trades)[0];
    if (offer === undefined) throw new Error('no offer');
    p.now += 600_000;
    p.table.seat({ type: 'presence', state: 'background' });
    p.table.seat({ type: 'presence', state: 'foreground' });
    p.wake?.fn();
    p.act(to, { type: 'TRADE_REJECT', offerId: offer.id });
    expect(p.ask).toEqual({ kind: 'pass', to: from, why: 'rejected', from: to });
    p.table.takeDevice(from);
    expect(p.holder).toBe(from);
  });

  it('a turn with nothing left to do waits for the answer to its offer, and after it', () => {
    let seen = 0;
    for (let seed = 100; seed < 130 && seen < 3; seed++) {
      const p = new Party(seed, 2, 0);
      const offer = (): ClientIntent | undefined => {
        const from = p.holder;
        const auto = p.last('timers').deadlines.some((d) => d.auto === true);
        if (from === null || !auto) return undefined;
        const to = p.table.people.find((s) => s !== from) as SeatId;
        for (const c of p.truth.cells.filter((x) => x.owner === to))
          for (let cash = 20; cash <= 400; cash += 20) {
            const x: ClientIntent = {
              type: 'TRADE_OFFER',
              to,
              give: { cash, cells: [], jailPass: 0 },
              get: { cash: 0, cells: [c.index], jailPass: 0 },
            };
            if (isLegal(p.truth, from, x)) return x;
          }
        return undefined;
      };
      p.play(() => p.finished || offer() !== undefined);
      const x = offer();
      if (x === undefined) continue;
      const from = p.holder as SeatId;
      const turnId = p.truth.turn?.turnId;
      p.act(from, x);
      if (p.ask?.kind !== 'pass' || p.ask.why !== 'trade') throw new Error('not passed on');
      const { to } = p.ask;
      p.table.takeDevice(to);
      p.now += 20_000;
      p.wake?.fn();
      const id = Object.values(p.last('state').state.trades)[0]?.id as number;
      p.act(to, { type: 'TRADE_REJECT', offerId: id });
      expect(p.ask).toEqual({ kind: 'pass', to: from, why: 'rejected', from: to });
      p.table.takeDevice(from);
      p.now += 20_000;
      p.wake?.fn();
      expect(p.truth.turn).toMatchObject({ turnId, seat: from, phase: 'postRoll' });
      seen += 1;
    }
    expect(seen).toBe(3);
  });

  it('after an auction in the turn of a bot the device is with the one who had it', () => {
    const p = new Party(20, 2, 3);
    let before: SeatId | null = null;
    let checked = 0;
    p.play((q) => {
      if (q.ask === null && q.holder !== null) before = q.holder;
      const { truth } = q;
      const botTurn = truth.turn !== null && !q.table.people.includes(truth.turn.seat);
      if (botTurn && q.ask === null && before !== null && !q.finished) {
        if (truth.seats[before]?.status === 'active') expect(q.holder).toBe(before);
        checked += 1;
      }
      return q.finished;
    });
    expect(checked).toBeGreaterThan(0);
  });

  it('a person out of the match is not asked again; the others play on', () => {
    const p = new Party(10, 3, 0).play((p) => p.holder !== null && p.truth.status === 'playing');
    const out = p.holder as SeatId;
    p.act(out, { type: 'FORFEIT' });
    expect(p.finished).toBe(false);
    p.passes.length = 0;
    p.play(() => p.finished || p.truth.round >= 4);
    expect(p.passes.length).toBeGreaterThan(0);
    expect(p.passes.map((x) => x.to)).not.toContain(out);
  });

  it('goes on from what was saved, asking for the person anew', () => {
    const p = new Party(11, 3, 1).play((p) => p.holder !== null && p.truth.round >= 3);
    const save = savedMatch(JSON.parse(JSON.stringify(p.saved)));
    if (save === null) throw new Error('not saved');
    expect(save.v).toBe(2);
    p.table.close();
    const next = new Party(12, 0, 0, save);
    expect(next.holder).toBeNull();
    expect(next.table.people).toEqual(p.table.people);
    expect(next.last('seatSlots')).toEqual(p.last('seatSlots'));
    next.play(() => next.finished);
  });
});
