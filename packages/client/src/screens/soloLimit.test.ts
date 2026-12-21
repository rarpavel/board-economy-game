// @vitest-environment jsdom
/** Round-3 audit u4 M7: «Грати» promises the limit the solo room will set (D143 for a newcomer, D122 otherwise). */
import { describe, expect, it } from 'vitest';
import { soloLimitMin } from './soloLimit.ts';

describe('solo limit on the hub', () => {
  it('a newcomer gets «Навчальний темп»: 20 min, 25 on 5 seats', () => {
    expect(soloLimitMin(4, true)).toBe(20);
    expect(soloLimitMin(2, true)).toBe(20);
    expect(soloLimitMin(5, true)).toBe(25);
  });

  it('otherwise, and while unknown, the host default: 40 min, 25 on 5 seats', () => {
    expect(soloLimitMin(4, false)).toBe(40);
    expect(soloLimitMin(4, null)).toBe(40);
    expect(soloLimitMin(5, false)).toBe(25);
  });
});
