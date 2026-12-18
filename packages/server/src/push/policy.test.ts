/** #120 decisions 4–5: one push a local day, quiet hours 22:00–09:00 local, in two time zones (fake clock). */
import { describe, expect, it } from 'vitest';
import { PUSH_KINDS } from '../db/schema.ts';
import { nextLocalHour } from '../accounts/time-zone.ts';
import { decidePush, isQuiet, URGENT_KINDS } from './policy.ts';

const KYIV = 'Europe/Kyiv'; // UTC+2 in winter
const NY = 'America/New_York'; // UTC−5 in winter

describe('push policy', () => {
  it('only three kinds exist: friend invite and rematch (urgent), weekly summary', () => {
    expect([...PUSH_KINDS]).toEqual(['friendInvite', 'rematch', 'weekly']);
    expect([...URGENT_KINDS].sort()).toEqual(['friendInvite', 'rematch']);
  });

  it('quiet hours are 22:00–09:00 local', () => {
    // 07:30 UTC = 09:30 Kyiv (awake), 02:30 New York (quiet).
    const at = new Date('2027-01-12T07:30:00Z');
    expect(isQuiet(at, KYIV)).toBe(false);
    expect(isQuiet(at, NY)).toBe(true);
    expect(isQuiet(new Date('2027-01-12T19:59:00Z'), KYIV)).toBe(false); // 21:59
    expect(isQuiet(new Date('2027-01-12T20:00:00Z'), KYIV)).toBe(true); // 22:00
    expect(isQuiet(new Date('2027-01-12T06:59:00Z'), KYIV)).toBe(true); // 08:59
  });

  it('urgent kinds: sent when awake and the day is unused, dropped in quiet hours or after the day’s push', () => {
    const at = new Date('2027-01-12T07:30:00Z');
    expect(decidePush('friendInvite', at, KYIV, false)).toEqual({ kind: 'send' });
    expect(decidePush('rematch', at, KYIV, true)).toEqual({ kind: 'drop', reason: 'daily' });
    expect(decidePush('friendInvite', at, NY, false)).toEqual({ kind: 'drop', reason: 'quiet' });
  });

  it('the weekly summary waits for 09:00 local: today’s in the night, tomorrow’s once the day’s push went', () => {
    const night = new Date('2027-01-11T05:00:00Z'); // Monday 07:00 Kyiv, 00:00 New York
    expect(decidePush('weekly', night, KYIV, false)).toEqual({
      kind: 'later',
      at: new Date('2027-01-11T07:00:00Z'),
    });
    expect(decidePush('weekly', night, NY, false)).toEqual({
      kind: 'later',
      at: new Date('2027-01-11T14:00:00Z'),
    });
    const noon = new Date('2027-01-11T10:00:00Z'); // 12:00 Kyiv
    expect(decidePush('weekly', noon, KYIV, false)).toEqual({ kind: 'send' });
    expect(decidePush('weekly', noon, KYIV, true)).toEqual({
      kind: 'later',
      at: new Date('2027-01-12T07:00:00Z'),
    });
    const late = new Date('2027-01-11T21:00:00Z'); // 23:00 Kyiv
    expect(decidePush('weekly', late, KYIV, false)).toEqual({
      kind: 'later',
      at: new Date('2027-01-12T07:00:00Z'),
    });
  });

  it('09:00 across a DST change is still 09:00 local', () => {
    // Kyiv moves to UTC+3 on 28.03.2027 at 03:00.
    expect(nextLocalHour(new Date('2027-03-28T00:30:00Z'), KYIV, 9)).toEqual(
      new Date('2027-03-28T06:00:00Z'),
    );
    expect(nextLocalHour(new Date('2027-03-27T12:00:00Z'), KYIV, 9)).toEqual(
      new Date('2027-03-28T06:00:00Z'),
    );
  });
});
