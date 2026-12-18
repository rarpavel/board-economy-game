/** #237 decision 7: the in-process registry of open web checkouts. */
import { describe, expect, it } from 'vitest';
import { CHECKOUT_HOLD_MS, CheckoutRegistry } from './checkout-registry.ts';

describe('CheckoutRegistry', () => {
  it('a checkout holds for 2 min from its creation; open until closed; listeners hear both', () => {
    const r = new CheckoutRegistry();
    const heard: string[] = [];
    const off = r.subscribe((u) => heard.push(u));
    r.opened('c1', 'u1', 1_000);
    expect(r.holdsUntil('u1', 1_000)).toBe(1_000 + CHECKOUT_HOLD_MS);
    expect(r.holdsUntil('u2', 1_000)).toBeNull();
    expect(r.holdsUntil('u1', 1_000 + CHECKOUT_HOLD_MS)).toBeNull();
    expect(r.isOpen('u1')).toBe(true);
    r.opened('c2', 'u1', 61_000);
    expect(r.holdsUntil('u1', 62_000)).toBe(61_000 + CHECKOUT_HOLD_MS);
    r.closed('c1');
    r.closed('c2');
    r.closed('c2');
    expect(r.isOpen('u1')).toBe(false);
    expect(heard).toEqual(['u1', 'u1', 'u1', 'u1']);
    off();
    r.opened('c3', 'u1', 70_000);
    expect(heard).toHaveLength(4);
  });

  it('forgets checkouts older than an hour; a throwing listener does not stop the others', () => {
    const r = new CheckoutRegistry();
    let calls = 0;
    r.subscribe(() => {
      throw new Error('boom');
    });
    r.subscribe(() => {
      calls += 1;
    });
    r.opened('old', 'u1', 0);
    r.opened('new', 'u2', 60 * 60_000 + 1);
    expect(r.isOpen('u1')).toBe(false);
    expect(calls).toBe(2);
  });
});
