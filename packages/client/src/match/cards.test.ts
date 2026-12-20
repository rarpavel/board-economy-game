import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { FALLBACK_SKIN_TERMS } from '../i18n/skinFallback.ts';
import {
  cardDef,
  disabledReason,
  effectLine,
  optionValues,
  scaledAmount,
  squareCap,
  squareCells,
} from './cards.ts';
import { effectText } from './CardPanel.tsx';

const config = createRulesetConfig(40, 4) as unknown as Config;

describe('event cards', () => {
  it('every card of the deck has a title and text, choice cards two options (texts-v1 §5.6)', () => {
    const missing: string[] = [];
    for (const c of config.deck) {
      const parts =
        c.effect.type === 'choice' ? ['title', 'text', 'opt1', 'opt2'] : ['title', 'text'];
      for (const p of parts)
        if (FALLBACK_SKIN_TERMS.uk[`card.${c.id}.${p}`] === undefined)
          missing.push(`card.${c.id}.${p}`);
    }
    expect(missing).toEqual([]);
  });

  it('scales by R = min(2, 1 + (round − 1) / 10): the bank pays down, the player pays up', () => {
    expect(scaledAmount(100, 1, false)).toBe(100);
    expect(scaledAmount(105, 4, false)).toBe(136); // 105 × 1.3 = 136.5
    expect(scaledAmount(105, 4, true)).toBe(137);
    expect(scaledAmount(100, 30, true)).toBe(200);
  });

  it('effect lines with numbers from the config', () => {
    expect(effectLine({ type: 'bankPays', amount: 100, scaleByRound: true }, 4)).toEqual({
      key: 'ui.card.gain',
      amount: 130,
    });
    expect(effectLine({ type: 'payBank', amount: 50, scaleByRound: false }, 9)).toEqual({
      key: 'ui.card.pay',
      amount: 50,
    });
    expect(effectLine({ type: 'drawAnother' }, 1)).toBeNull();
    const t = createTranslator('uk');
    expect(effectText(t, 'uk', { key: 'ui.card.shift', n: 3 })).toBe('+3 клітинки');
    expect(effectText(t, 'uk', { key: 'ui.card.moveTo', cell: 0 })).toBe('Рух: Роздоріжжя');
    expect(
      effectText(t, 'uk', {
        key: 'ui.card.globalUpgrade',
        bp: 2500,
      }),
    ).toBe('Покращення −25%');
  });

  it('choice option values and the reasons an option is off (D238)', () => {
    expect(optionValues({ type: 'bankPays', amount: 60, scaleByRound: true }, 11)).toEqual({
      amount: 120,
    });
    expect(optionValues({ type: 'moveTo', cell: 0, passStartBonus: true }, 1)).toEqual({ cell: 0 });
    const s = { lastRound: true } as State;
    expect(disabledReason({ type: 'jailPass' }, s)).toBe('hasPass');
    expect(disabledReason({ type: 'skipNextTurn' }, s)).toBe('lastRound');
    expect(disabledReason({ type: 'nothing' }, s)).toBeNull();
  });

  it('«Торги на площі»: own, unmortgaged holdings outside upgraded groups; the cap rounds down', () => {
    const group = (i: number): string | null => {
      const d = config.board[i];
      return d?.kind === 'property' ? d.group : null;
    };
    const a = config.board.findIndex((d) => d.kind === 'property');
    const sameGroup = config.board.findIndex((d, i) => i !== a && group(i) === group(a));
    const other = config.board.findIndex((d, i) => d.kind === 'property' && group(i) !== group(a));
    const infra = config.board.findIndex((d) => d.kind === 'infra');
    const cells = config.board.map((_, index) => ({
      index,
      owner: [a, other, infra].includes(index) ? 0 : null,
      level: index === sameGroup ? 1 : 0,
      mortgage: index === other ? { principal: 1, feePaid: false } : null,
      builtAtGlobalTurn: null,
    }));
    expect(squareCells({ cells } as unknown as State, config, 0)).toEqual([infra]);
    expect(squareCap(config, 190, 14900)).toBe(283);
    expect(cardDef(config, '7')?.effect.type).toBe('choice');
  });
});
