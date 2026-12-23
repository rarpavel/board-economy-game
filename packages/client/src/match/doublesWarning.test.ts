/** Clarity audit r1 M4: after the second double the player is told what a third does. */
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../events/eventQueue.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { doublesWarning, NO_DOUBLES, type DoublesWatch } from './toasts.ts';

const t = createTranslator('uk');
const ev = (type: string, payload: Record<string, unknown>): GameEvent =>
  ({ type, payload }) as unknown as GameEvent;

function run(events: readonly GameEvent[], me = 0): string[] {
  let w: DoublesWatch = NO_DOUBLES;
  const out: string[] = [];
  for (const e of events) {
    const r = doublesWarning(t, w, e, me);
    w = r.watch;
    if (r.text !== null) out.push(r.text);
  }
  return out;
}

const double = ev('DICE_ROLLED', { seat: 0, dice: [3, 3] });
const moved = ev('MOVED', { seat: 0, from: 0, to: 6, steps: 6 });

describe('second double warning', () => {
  it('warns once as the token lands after the second double', () => {
    const out = run([ev('TURN_STARTED', { seat: 0 }), double, moved, double, moved, moved]);
    expect(out).toEqual([`Два дублі: третій веде в «${t('term.jail')}»`]);
  });

  it('the first double alone and another seat’s doubles say nothing', () => {
    expect(run([double, moved])).toEqual([]);
    expect(run([double, moved, double, moved], 1)).toEqual([]);
  });

  it('a double that frees from «Затримка» does not count', () => {
    const out = run([double, ev('RELEASED', { seat: 0, how: 'double' }), moved, double, moved]);
    expect(out).toEqual([]);
  });

  it('a new turn starts over', () => {
    expect(run([double, moved, ev('TURN_STARTED', { seat: 1 }), double, moved])).toEqual([]);
  });
});
