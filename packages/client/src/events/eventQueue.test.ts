import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { EventQueue, baseDurationMs, type GameEvent, type PlayedEvent } from './eventQueue.ts';

const turn = (seat: number, turnId: number): WireEvent => ({
  type: 'TURN_STARTED',
  payload: { seat, turnId },
});
const dice = (seat: number): WireEvent => ({
  type: 'DICE_ROLLED',
  payload: { seat, dice: [3, 4] },
});
const moved = (seat: number, from: number, steps: number): WireEvent => ({
  type: 'MOVED',
  payload: { seat, from, to: (from + steps) % 32, steps },
});

function harness(mode: 'normal' | 'fast' | 'off' = 'normal') {
  const played: PlayedEvent[] = [];
  const log: string[] = [];
  const q = new EventQueue(
    {
      onPlay: (p) => {
        played.push(p);
        log.push(`play ${p.event.type} ${p.durationMs}`);
      },
      onJump: () => log.push('jump'),
      onIdle: () => log.push('idle'),
    },
    mode,
  );
  return { q, played, log };
}

describe('event queue with an animation budget (Z23)', () => {
  it('plays events in order, each after the previous one ends (fake clock)', () => {
    const { q, log } = harness();
    q.push(1, [turn(0, 1), dice(0), moved(0, 0, 7)]);
    q.update(0);
    // TURN_STARTED has no animation, the dice take 900 ms.
    expect(log).toEqual(['play TURN_STARTED 0', 'play DICE_ROLLED 900']);
    q.update(899);
    expect(log).toHaveLength(2);
    q.update(900);
    expect(log.at(-1)).toBe('play MOVED 1120');
    q.update(2019);
    expect(log.at(-1)).toBe('play MOVED 1120');
    expect(q.isIdle).toBe(false);
    q.update(2020);
    expect(log.at(-1)).toBe('idle');
    expect(q.isIdle).toBe(true);
  });

  it('plays ×2 when more than one turn behind, then jumps to the final state', () => {
    const { q, log } = harness();
    q.push(1, [dice(0), turn(1, 2), dice(1), turn(2, 3), dice(2)]);
    q.update(0);
    // Two turn starts wait behind the first dice: ×2.
    expect(log[0]).toBe('play DICE_ROLLED 450');

    const h = harness();
    h.q.push(1, [dice(0), turn(1, 2), dice(1), turn(2, 3), dice(2), turn(3, 4), dice(3)]);
    h.q.update(0);
    expect(h.log).toEqual(['jump']);
    expect(h.q.pending).toBe(0);
  });

  it('back at normal speed once caught up', () => {
    const { q, played } = harness();
    q.push(1, [dice(0), turn(1, 2), dice(1), turn(2, 3), dice(2)]);
    for (let t = 0; t <= 5000; t += 50) q.update(t);
    expect(played.map((p) => p.durationMs)).toEqual([450, 0, 900, 0, 900]);
  });

  it('honours the motion mode', () => {
    const fast = harness('fast');
    fast.q.push(1, [dice(0)]);
    fast.q.update(0);
    expect(fast.played[0]?.durationMs).toBe(360);
    const off = harness('off');
    off.q.push(1, [dice(0), moved(0, 0, 5)]);
    off.q.update(0);
    expect(off.played.map((p) => p.durationMs)).toEqual([0, 0]);
    expect(off.log.at(-1)).toBe('idle');
  });

  it('keeps split messages of one seq, ignores older seqs and unknown kinds', () => {
    const { q, played } = harness('off');
    q.push(5, [dice(0)]);
    q.push(5, [moved(0, 0, 3)]);
    q.push(4, [dice(1)]);
    q.push(6, [{ type: 'FUTURE_KIND', payload: {} }, dice(2)]);
    q.update(0);
    expect(played.map((p) => [p.seq, p.event.type])).toEqual([
      [5, 'DICE_ROLLED'],
      [5, 'MOVED'],
      [6, 'DICE_ROLLED'],
    ]);
  });

  it('reset drops everything on a full state', () => {
    const { q } = harness();
    q.push(1, [dice(0), dice(1)]);
    q.reset();
    expect(q.pending).toBe(0);
  });

  it('move time is 350 + 110·n within 500–1500 ms', () => {
    const m = (steps: number): GameEvent =>
      ({ type: 'MOVED', payload: { seat: 0, from: 0, to: 0, steps } }) as GameEvent;
    expect(baseDurationMs(m(1))).toBe(500);
    expect(baseDurationMs(m(7))).toBe(1120);
    expect(baseDurationMs(m(12))).toBe(1500);
  });
});
