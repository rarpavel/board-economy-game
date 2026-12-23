/**
 * Clarity check r1: the journal had a rent twice, «Рента → Бот 1: 6» (the voice line) and «Рента → Бот 1: 6 за
 * «Цукрова лавка»» (the money toast). A rent the viewer is party to keeps only the toast's entry.
 */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { announcement, journalSay } from './announce.ts';

const t = createTranslator('uk');
const rent = (from: number, to: number): WireEvent =>
  ({ type: 'MONEY', payload: { from, to, amount: 6, cause: 'rent' } }) as unknown as WireEvent;
const say = (e: WireEvent) =>
  announcement(e, { me: 0, t, locale: 'uk', cellName: String, dice: null, stepSec: null });

describe('rent in the journal once', () => {
  it('the viewer paid or got it: voiced, not journaled again', () => {
    for (const e of [rent(0, 1), rent(1, 0)]) {
      const s = journalSay(e, say(e), t, 0);
      expect(s?.text).toContain('Рента →');
      expect(s?.journal).toBeNull();
    }
  });

  it('a rent between others keeps its journal line', () => {
    const e = rent(1, 2);
    expect(journalSay(e, say(e), t, 0)?.journal).toBeUndefined();
  });
});
