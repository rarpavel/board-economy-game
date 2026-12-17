import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { HintMessage } from '@rollisle/protocol';
import type { Config } from '../board/model.ts';
import { hintView } from './hintText.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const t = (key: string): string => `<${key}>`;
const view = (h: Omit<HintMessage, 'type'>) =>
  hintView({ type: 'hint', ...h } as HintMessage, config, 'uk', t);

describe('hintView (#96)', () => {
  it('on-card concepts have no line', () => {
    expect(view({ concept: 'L01', params: {} })).toBeNull();
    expect(view({ concept: 'L02', params: {} })).toBeNull();
    expect(view({ concept: 'L09', params: {} })).toBeNull();
  });

  it('L03 by side', () => {
    expect(view({ concept: 'L03', params: { side: 'payer' } })?.key).toBe('hint.L03.payer');
    expect(view({ concept: 'L03', params: { side: 'receiver' } })?.key).toBe('hint.L03.receiver');
  });

  it('L04: cash and swap buttons open a trade draft; none without a target', () => {
    const cash = view({
      concept: 'L04',
      params: { button: { kind: 'cash', target: 2, cell: 3, amount: 84 } },
    });
    expect(cash?.values).toEqual({ 'rules.groupRentMult': config.groupRentMultiplier });
    expect(cash?.button?.key).toBe('hint.L04.offer');
    expect(cash?.button?.values['nick']).toBe('3');
    expect(cash?.button?.action).toEqual({
      kind: 'trade',
      target: 2,
      cell: 3,
      cash: 84,
      give: null,
    });
    const swap = view({
      concept: 'L04',
      params: { button: { kind: 'swap', target: 1, cell: 3, give: 6 } },
    });
    expect(swap?.button?.key).toBe('hint.L04.swap');
    expect(swap?.button?.action).toEqual({ kind: 'trade', target: 1, cell: 3, cash: 0, give: 6 });
    expect(view({ concept: 'L04', params: { button: null } })?.button).toBeNull();
  });

  it('L06 and L11 open the basket; L08 opens «Моє майно»', () => {
    expect(view({ concept: 'L06', params: { button: { cell: 8 } } })?.button?.action).toEqual({
      kind: 'build',
      cell: 8,
    });
    expect(view({ concept: 'L06', params: { button: null } })?.values).toEqual({
      'rules.levelRentMult3': config.levelRentMultipliers[2],
    });
    expect(view({ concept: 'L11', params: { button: { cell: 9 } } })?.key).toBe('hint.L11');
    const l08 = view({ concept: 'L08', params: { cell: 1, amount: 35 } });
    expect(l08?.button?.action).toEqual({ kind: 'property', cell: 1 });
  });

  it('L14 by role, financier redeem and the traveler start name', () => {
    expect(view({ concept: 'L14', params: { role: 'negotiator' } })?.key).toBe(
      'hint.L14.negotiator',
    );
    expect(view({ concept: 'L14', params: { role: 'builder', amount: 18 } })?.key).toBe(
      'hint.L14.builder',
    );
    expect(
      view({ concept: 'L14', params: { role: 'financier', amount: 9, redeem: true } })?.key,
    ).toBe('hint.L14.financier.redeem');
    const tr = view({ concept: 'L14', params: { role: 'traveler', amount: 60 } });
    expect(tr?.values['cell.0']).toBe('<term.start>');
    expect(tr?.values['role.name']).toBe('<role.traveler.name>');
  });

  it('the rest are plain lines', () => {
    for (const concept of ['L05', 'L12', 'L13', 'L15', 'L16'] as const) {
      expect(view({ concept, params: {} })).toMatchObject({ key: `hint.${concept}`, button: null });
    }
    expect(view({ concept: 'L07', params: { n: 2 } })?.values).toEqual({ n: 2 });
    expect(view({ concept: 'L10', params: {} })?.key).toBe('hint.L10');
  });
});
