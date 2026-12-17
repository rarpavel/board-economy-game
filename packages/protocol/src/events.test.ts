/** Typed projected events (#151, D84): no drift from the engine `DomainEvent`, and they fit the wire message. */
import type { DomainEvent } from '@rollisle/engine';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { ProjectedEvent, ServerMessage, WireEvent } from './index.ts';

type Norm<T> = T extends object ? { readonly [K in keyof T]: Norm<Exclude<T[K], undefined>> } : T;

describe('ProjectedEvent', () => {
  it('= engine DomainEvent', () => {
    expectTypeOf<Norm<ProjectedEvent>>().toEqualTypeOf<Norm<DomainEvent>>();
  });

  it('every typed event is a valid WireEvent in an events message', () => {
    const ev: ProjectedEvent = {
      type: 'MONEY',
      payload: { from: 1, to: null, amount: 120, cause: 'rent' },
    };
    expect(WireEvent.safeParse(ev).success).toBe(true);
    expect(ServerMessage.safeParse({ type: 'events', seq: 7, events: [ev] }).success).toBe(true);
  });

  it('rejects unknown kinds, extra keys and floats', () => {
    expect(ProjectedEvent.safeParse({ type: 'NOPE', payload: {} }).success).toBe(false);
    expect(
      ProjectedEvent.safeParse({ type: 'JAILED', payload: { seat: 1, deckOrder: ['1'] } }).success,
    ).toBe(false);
    expect(
      ProjectedEvent.safeParse({
        type: 'MONEY',
        payload: { from: 0, to: 1, amount: 1.5, cause: 'trade' },
      }).success,
    ).toBe(false);
    expect(ProjectedEvent.safeParse({ type: 'EMERGENCY_TIME', payload: {} }).success).toBe(true);
  });
});
