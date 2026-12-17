/** #72 decision 4: a draining machine keeps its matches, then exits; a hard deadline per match. */
import { describe, expect, it } from 'vitest';
import { DeployDrain, drainDeadline, type DrainingRoom } from './drain.ts';

const MIN = 60_000;

function setup(rooms: DrainingRoom[]) {
  let now = 0;
  const calls: string[] = [];
  const flags: boolean[] = [];
  const drain = new DeployDrain({
    rooms: () => rooms,
    now: () => now,
    setDraining: (v) => flags.push(v),
    exit: () => {
      calls.push('exit');
    },
  });
  return {
    drain,
    calls,
    flags,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('drainDeadline', () => {
  it('is start + 3 × limit + 60 min (D164 with the 60-min solo pause of D194)', () => {
    expect(drainDeadline(1_000, 90)).toBe(1_000 + 3 * 90 * MIN + 60 * MIN);
  });
});

describe('DeployDrain', () => {
  it('does nothing before begin()', () => {
    const t = setup([]);
    t.drain.tick();
    expect(t.calls).toEqual([]);
    expect(t.drain.active).toBe(false);
  });

  it('begin() marks the process as draining once; repeated calls are no-ops', () => {
    const t = setup([{ deadlineAt: () => 10 * MIN }]);
    expect(t.drain.begin()).toBe(true);
    expect(t.drain.begin()).toBe(false);
    expect(t.flags).toEqual([true]);
  });

  it('exits as soon as no room is left', () => {
    const rooms: DrainingRoom[] = [{ deadlineAt: () => 10 * MIN }];
    const t = setup(rooms);
    t.drain.begin();
    t.drain.tick();
    expect(t.calls).toEqual([]);
    rooms.pop();
    t.drain.tick();
    expect(t.calls).toEqual(['exit']);
    t.drain.tick();
    expect(t.calls).toEqual(['exit']);
  });

  it('a waiting room (no deadline) is waited for: it expires by itself (D86)', () => {
    const t = setup([{ deadlineAt: () => null }]);
    t.drain.begin();
    t.advance(24 * 60 * MIN);
    t.drain.tick();
    expect(t.calls).toEqual([]);
  });

  it('matches past their deadline go through the SIGTERM path once every match has passed it', () => {
    const t = setup([{ deadlineAt: () => 100 * MIN }, { deadlineAt: () => 300 * MIN }]);
    t.drain.begin();
    t.advance(200 * MIN);
    t.drain.tick();
    expect(t.calls).toEqual([]);
    t.advance(100 * MIN);
    t.drain.tick();
    expect(t.calls).toEqual(['exit']);
  });
});
