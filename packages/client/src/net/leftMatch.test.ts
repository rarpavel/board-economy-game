/** Scenario audit r5 group 2 L-5 (spec §25 З449): the code of a match this device left with «Вийти». */
import { describe, expect, it } from 'vitest';
import { leftCodeIs, rememberLeftCode } from './leftMatch.ts';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

describe('left match code', () => {
  it('names only the left code, and only for two hours', () => {
    const s = new MemoryStorage();
    expect(leftCodeIs(s, 'ABCD', 1_000)).toBe(false);
    rememberLeftCode(s, 'ABCD', 1_000);
    expect(leftCodeIs(s, 'ABCD', 1_000 + 60_000)).toBe(true);
    expect(leftCodeIs(s, 'WXYZ', 1_000 + 60_000)).toBe(false);
    expect(leftCodeIs(s, 'ABCD', 1_000 + 2 * 60 * 60 * 1000)).toBe(false);
  });

  it('a broken entry reads as none', () => {
    const s = new MemoryStorage();
    s.setItem('rollisle.leftCode', '{not json');
    expect(leftCodeIs(s, 'ABCD')).toBe(false);
    s.setItem('rollisle.leftCode', JSON.stringify({ code: 'ABCD' }));
    expect(leftCodeIs(s, 'ABCD')).toBe(false);
  });
});
